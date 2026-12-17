"""Database connectors: pull a table from PostgreSQL, MySQL, MariaDB or SQL Server into the landing volume
as a Parquet file (types kept), register it for Bronze, and refresh it on a schedule.

Where things live
  * The login (user name and password) is in the Databricks secret scope "dataflow", key db_<catalog>_<source>.
    It is never stored in a table, returned to the browser or logged.
  * Everything else (engine, host, table, schedule, watermark, last run) is in <catalog>.metadata.db_sources.

Pulls run in this backend, not in Databricks: Databricks Free Edition only lets notebooks reach a short list of
trusted sites, so it can't open a connection to your database. "Pull now" runs at once; scheduled pulls run
when the hourly GitHub Actions workflow calls /api/cron/db-pulls (see .github/workflows/db-pulls.yml).

With an incremental column (an id or an updated_at that only grows), each pull lands only rows newer than the
last one, oldest first, at most DB_PULL_MAX_ROWS per pull; a backlog catches up over the next pulls.
Without one, every pull lands a full copy of the table (Silver's de-duplication keeps one row per key).
"""
import base64
import io
import ipaddress
import json
import logging
import re
import socket
import uuid
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal

from databricks.sdk.errors import NotFound, ResourceAlreadyExists

from app.core.config import get_settings
from app.services import databricks_service, db_drivers
from app.services.databricks_service import quote_identifier
from app.services.upload_service import build_landing_dir, uploads_table

logger = logging.getLogger(__name__)

SCOPE = "dataflow"
SOURCE_RE = re.compile(r"^[a-z][a-z0-9_]{0,59}$")
HOST_RE = re.compile(r"^[A-Za-z0-9.\-]{1,253}$")
REFRESH_HOURS = (1, 2, 3, 4, 6, 8, 12, 24)
PREVIEW_ROWS = 10
MAX_SAVED = 20
UPLOADED_BY = "db_connector"
DUE_SLACK = timedelta(minutes=10)  # an hourly source is due even if the hourly call comes a few minutes early
UNSAFE_CHARS = re.compile(r"[^0-9a-zA-Z_]+")


# ---------- the login, in the Databricks secret scope ----------
def secret_key(source_name: str) -> str:
    return f"db_{get_settings().databricks_catalog}_{source_name}"


def save_login(source_name: str, user: str, password: str) -> None:
    client = databricks_service.get_workspace_client()
    try:
        client.secrets.create_scope(SCOPE)
    except ResourceAlreadyExists:
        pass
    client.secrets.put_secret(SCOPE, secret_key(source_name), string_value=json.dumps({"user": user, "password": password}))


def load_login(source_name: str) -> dict | None:
    try:
        value = databricks_service.get_workspace_client().secrets.get_secret(SCOPE, secret_key(source_name)).value
    except NotFound:
        return None
    if not value:
        return None
    try:
        login = json.loads(base64.b64decode(value).decode())
    except ValueError:
        return None
    return login if isinstance(login, dict) and login.get("user") else None


def delete_login(source_name: str) -> None:
    try:
        databricks_service.get_workspace_client().secrets.delete_secret(SCOPE, secret_key(source_name))
    except NotFound:
        pass


# ---------- checks ----------
def check_source_name(name: str) -> str:
    name = (name or "").strip()
    if not SOURCE_RE.match(name):
        raise ValueError("Source name: lowercase letters, numbers and _ only, starting with a letter.")
    return name


def check_host(host: str, port: int) -> str:
    """Only public addresses, so the app can't be used to probe Render's or anyone's internal network.
    DB_ALLOW_PRIVATE_HOSTS=true allows localhost and private ranges (for running the app on your own machine)."""
    host = (host or "").strip()
    if not HOST_RE.match(host):
        raise ValueError("Host: a name like db.example.com or an IP address (no http://, no port).")
    if not 1 <= int(port) <= 65535:
        raise ValueError("Port must be between 1 and 65535.")
    if get_settings().db_allow_private_hosts:
        return host
    try:
        infos = socket.getaddrinfo(host, port, proto=socket.IPPROTO_TCP)
    except socket.gaierror as error:
        raise ValueError(f"Could not resolve {host}.") from error
    for info in infos:
        if not ipaddress.ip_address(info[4][0].split("%")[0]).is_global:
            raise ValueError(f"{host} is a private or internal address, so it is blocked. "
                             "Use the database's public address (set DB_ALLOW_PRIVATE_HOSTS=true only when "
                             "running DataFlow on your own machine).")
    return host


def _connection(c: dict, source_name: str | None = None):
    """Open a read-only connection. No password given: use the login saved for this source."""
    e = db_drivers.engine(c["engine"])
    host = check_host(c["host"], c.get("port") or e.port)
    user, password = (c.get("user") or "").strip(), c.get("password") or ""
    if not password and source_name:
        saved = load_login(source_name)
        if saved:
            user, password = user or saved["user"], saved.get("password", "")
    if not user:
        raise ValueError("Enter the database user name.")
    if not (c.get("database") or "").strip():
        raise ValueError("Enter the database name.")
    return db_drivers.open_connection(e.key, host, int(c.get("port") or e.port), c["database"].strip(), user,
                                      password, c.get("tls") or "verify")


def _find_table(conn, c: dict, schema: str, table: str) -> tuple[str, list[dict]]:
    """The table must exist, and its columns come from the database: only these names are ever quoted into SQL."""
    e = db_drivers.engine(c["engine"])
    schema = "" if e.default_schema == "" else (schema or e.default_schema)
    columns = db_drivers.list_columns(conn, e.key, c["database"].strip(), schema, table)
    if not columns:
        where = f"{schema}.{table}" if schema else table
        raise ValueError(f"Table {where} was not found, or this user can't read it.")
    return schema, columns


def _pick_columns(columns: list[dict], wanted: list[str] | None) -> list[str]:
    names = [c["name"] for c in columns]
    if not wanted:
        return names
    missing = [w for w in wanted if w not in names]
    if missing:
        raise ValueError(f"Columns not in the table: {', '.join(missing)}.")
    return [n for n in names if n in wanted]  # table order


# ---------- values -> Parquet ----------
def clean_names(names: list[str]) -> list[str]:
    """The same cleaning the Bronze pipeline does ('Unit Price' -> 'unit_price'), made unique."""
    out: list[str] = []
    for name in names:
        base = UNSAFE_CHARS.sub("_", name.strip()).strip("_").lower() or "column"
        candidate, n = base, 2
        while candidate in out:
            candidate, n = f"{base}_{n}", n + 1
        out.append(candidate)
    return out


def _plain(value):
    if isinstance(value, (bytes, bytearray, memoryview)):
        return bytes(value)
    if isinstance(value, (dict, list)):
        return json.dumps(value, default=str)
    if isinstance(value, uuid.UUID):
        return str(value)
    return value


def to_parquet(names: list[str], rows: list[tuple]) -> tuple[bytes, list[dict]]:
    import pyarrow as pa
    import pyarrow.parquet as pq

    arrays = []
    for i in range(len(names)):
        values = [_plain(r[i]) for r in rows]
        try:
            array = pa.array(values)
        except (pa.ArrowInvalid, pa.ArrowTypeError, OverflowError):  # mixed or exotic types: keep them as text
            array = pa.array([None if v is None else str(v) for v in values], type=pa.string())
        if pa.types.is_null(array.type):  # a column with only NULLs in this pull
            array = pa.array(values, type=pa.string())
        arrays.append(array)
    table = pa.table(arrays, names=clean_names(names))
    buffer = io.BytesIO()
    pq.write_table(table, buffer, compression="snappy")
    return buffer.getvalue(), [{"name": f.name, "type": str(f.type)} for f in table.schema]


def _json_safe(value):
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, timedelta):
        return str(value)
    value = _plain(value)
    if isinstance(value, bytes):
        return f"<{len(value)} bytes>"
    return value


# ---------- watermark: the last incremental value, typed so it goes back to the database as the same type ----------
def dump_watermark(value) -> str | None:
    if value is None:
        return None
    for kind, cls in (("datetime", datetime), ("date", date), ("decimal", Decimal), ("int", int), ("float", float)):
        if isinstance(value, cls) and not isinstance(value, bool):
            return json.dumps({"type": kind, "value": value.isoformat() if kind in ("datetime", "date") else str(value)})
    return json.dumps({"type": "str", "value": str(value)})


def load_watermark(raw: str | None):
    if not raw:
        return None
    try:
        w = json.loads(raw)
        kind, value = w["type"], w["value"]
    except (ValueError, KeyError, TypeError):
        return None
    return {"datetime": datetime.fromisoformat, "date": date.fromisoformat, "decimal": Decimal, "int": int,
            "float": float}.get(kind, str)(value)


def show_watermark(raw: str | None) -> str | None:
    value = load_watermark(raw)
    return None if value is None else str(_json_safe(value))


# ---------- the saved sources table ----------
def saved_table() -> str:
    s = get_settings()
    return ".".join(quote_identifier(p) for p in (s.databricks_catalog, s.databricks_metadata_schema, "db_sources"))


def _ensure_table() -> None:
    databricks_service.execute_statement(
        f"""CREATE TABLE IF NOT EXISTS {saved_table()} (
              source_name STRING, engine STRING, host STRING, port INT, database_name STRING, tls STRING,
              schema_name STRING, table_name STRING, columns_json STRING, incremental_column STRING,
              refresh_hours INT, on_schedule BOOLEAN, last_watermark STRING, last_rows BIGINT,
              last_pulled_at TIMESTAMP, last_status STRING, last_error STRING,
              created_at TIMESTAMP, updated_at TIMESTAMP)"""
    )


def _row(row: dict) -> dict:
    row = dict(row)
    try:
        row["columns"] = json.loads(row.pop("columns_json") or "[]")
    except ValueError:
        row["columns"] = []
    row["on_schedule"] = bool(row.get("on_schedule"))
    row["watermark"] = show_watermark(row.get("last_watermark"))
    return row


def list_saved() -> list[dict]:
    _ensure_table()
    return [_row(r) for r in databricks_service.query_rows(f"SELECT * FROM {saved_table()} ORDER BY source_name")]


def get_saved(source_name: str, missing_ok: bool = False) -> dict | None:
    name = check_source_name(source_name)
    _ensure_table()
    rows = databricks_service.query_rows(f"SELECT * FROM {saved_table()} WHERE source_name = :name", {"name": name})
    if not rows:
        if missing_ok:
            return None
        raise ValueError(f"'{name}' is not a saved database source.")
    return _row(rows[0])


def _connection_of(cfg: dict) -> dict:
    return {"engine": cfg["engine"], "host": cfg["host"], "port": cfg["port"], "database": cfg["database_name"],
            "tls": cfg["tls"] or "verify"}


def _name_taken_by_other_source(name: str) -> bool:
    rows = databricks_service.query_rows(
        f"SELECT COUNT(*) AS n FROM {uploads_table()} WHERE source_name = :name AND uploaded_by <> :by",
        {"name": name, "by": UPLOADED_BY},
    )
    return bool(rows and rows[0]["n"])


# ---------- what the UI calls ----------
def engines() -> list[dict]:
    return db_drivers.describe_engines()


def browse(c: dict, source_name: str | None = None) -> dict:
    """Connect and list the tables and views this login can read."""
    conn = _connection(c, source_name)
    try:
        tables = db_drivers.list_tables(conn, c["engine"], c["database"].strip())
    finally:
        conn.close()
    return {"tables": tables, "count": len(tables)}


def preview(c: dict, schema: str, table: str, source_name: str | None = None) -> dict:
    conn = _connection(c, source_name)
    try:
        schema, columns = _find_table(conn, c, schema, table)
        sql = db_drivers.build_select(c["engine"], schema, table, [col["name"] for col in columns], limit=PREVIEW_ROWS)
        names, rows = db_drivers.fetch(conn, sql, max_rows=PREVIEW_ROWS)
    finally:
        conn.close()
    return {"schema": schema, "table": table, "columns": columns,
            "incremental_candidates": db_drivers.incremental_candidates(columns),
            "rows": [{n: _json_safe(v) for n, v in zip(names, r)} for r in rows]}


def save(source_name: str, connection: dict, schema: str, table: str, columns: list[str] | None = None,
         incremental_column: str = "", refresh_hours: int = 24, on_schedule: bool = True) -> dict:
    """Check the table can be read with this login, then keep the login in the secret scope and the rest here."""
    name = check_source_name(source_name)
    if refresh_hours not in REFRESH_HOURS:
        raise ValueError(f"Refresh every {', '.join(map(str, REFRESH_HOURS))} hours.")
    conn = _connection(connection, name)
    try:
        schema, table_columns = _find_table(conn, connection, schema, table)
    finally:
        conn.close()
    picked = _pick_columns(table_columns, columns)
    incremental_column = (incremental_column or "").strip()
    if incremental_column and incremental_column not in [c["name"] for c in table_columns]:
        raise ValueError(f"'{incremental_column}' is not a column of {table}.")
    if incremental_column and incremental_column not in picked:
        picked.append(incremental_column)

    _ensure_table()
    existing = get_saved(name, missing_ok=True)
    e = db_drivers.engine(connection["engine"])
    if existing and (existing["engine"], existing["host"], existing["database_name"], existing["schema_name"],
                     existing["table_name"]) != (e.key, connection["host"].strip(), connection["database"].strip(),
                                                 schema, table):
        # Saving would silently point an existing source (and its Bronze table) at another table
        raise ValueError(f"'{name}' already pulls {existing['table_name']} from {existing['host']}/"
                         f"{existing['database_name']}. Choose another source name, or remove that source first.")
    if not existing:
        if _name_taken_by_other_source(name):
            raise ValueError(f"'{name}' is already a file or API source. Choose another source name.")
        if len(list_saved()) >= MAX_SAVED:
            raise ValueError(f"Up to {MAX_SAVED} database sources can be saved. Remove one first.")
    if connection.get("password"):
        save_login(name, connection["user"].strip(), connection["password"])
    elif not load_login(name):
        raise ValueError("Enter the password: there is no saved login for this source yet.")

    same_target = bool(existing) and (existing["schema_name"], existing["table_name"], existing["incremental_column"]) == \
        (schema, table, incremental_column)
    record = {"name": name, "engine": e.key, "host": connection["host"].strip(), "port": int(connection.get("port") or e.port),
              "db": connection["database"].strip(), "tls": connection.get("tls") or "verify", "schema": schema,
              "table": table, "cols": json.dumps(picked if columns else []), "inc": incremental_column,
              "hours": int(refresh_hours), "on": bool(on_schedule), "keep": same_target}
    databricks_service.execute_statement(
        f"""MERGE INTO {saved_table()} AS t
            USING (SELECT :name AS source_name) AS s ON t.source_name = s.source_name
            WHEN MATCHED THEN UPDATE SET engine = :engine, host = :host, port = :port, database_name = :db, tls = :tls,
              schema_name = :schema, table_name = :table, columns_json = :cols, incremental_column = :inc,
              refresh_hours = :hours, on_schedule = :on, updated_at = current_timestamp(),
              last_watermark = CASE WHEN :keep THEN t.last_watermark ELSE NULL END
            WHEN NOT MATCHED THEN INSERT (source_name, engine, host, port, database_name, tls, schema_name, table_name,
              columns_json, incremental_column, refresh_hours, on_schedule, created_at, updated_at)
              VALUES (:name, :engine, :host, :port, :db, :tls, :schema, :table, :cols, :inc, :hours, :on,
                      current_timestamp(), current_timestamp())""",
        record,
    )
    return get_saved(name)


def update(source_name: str, on_schedule: bool | None = None, refresh_hours: int | None = None) -> dict:
    name = get_saved(source_name)["source_name"]
    sets, params = [], {"name": name}
    if on_schedule is not None:
        sets.append("on_schedule = :on")
        params["on"] = bool(on_schedule)
    if refresh_hours is not None:
        if refresh_hours not in REFRESH_HOURS:
            raise ValueError(f"Refresh every {', '.join(map(str, REFRESH_HOURS))} hours.")
        sets.append("refresh_hours = :hours")
        params["hours"] = int(refresh_hours)
    if sets:
        databricks_service.execute_statement(
            f"UPDATE {saved_table()} SET {', '.join(sets)}, updated_at = current_timestamp() WHERE source_name = :name",
            params)
    return get_saved(name)


def reset_watermark(source_name: str) -> dict:
    """The next pull reads the whole table again."""
    name = get_saved(source_name)["source_name"]
    databricks_service.execute_statement(
        f"UPDATE {saved_table()} SET last_watermark = NULL, updated_at = current_timestamp() WHERE source_name = :name",
        {"name": name})
    return get_saved(name)


def remove(source_name: str, missing_ok: bool = False) -> dict:
    """Forgets the settings and the saved login. Landed files and tables stay (Delete source removes those)."""
    name = check_source_name(source_name)
    try:
        _ensure_table()
        databricks_service.execute_statement(f"DELETE FROM {saved_table()} WHERE source_name = :name", {"name": name})
    except Exception:
        if not missing_ok:
            raise
    delete_login(name)
    return {"source_name": name, "removed": True}


# ---------- pulling ----------
def _read(cfg: dict, max_rows: int) -> dict:
    """Read the rows of one pull. Returns rows, names and the new watermark; lands nothing."""
    c = _connection_of(cfg)
    inc = cfg["incremental_column"] or ""
    watermark = load_watermark(cfg.get("last_watermark")) if inc else None
    conn = _connection(c, cfg["source_name"])
    try:
        schema, columns = _find_table(conn, c, cfg["schema_name"] or "", cfg["table_name"])
        picked = _pick_columns(columns, cfg["columns"])
        if inc and inc not in picked:
            raise ValueError(f"The incremental column '{inc}' is no longer in {cfg['table_name']}.")
        sql = db_drivers.build_select(cfg["engine"], schema, cfg["table_name"], picked, inc, watermark is not None,
                                      limit=max_rows + 1)
        names, rows = db_drivers.fetch(conn, sql, (watermark,) if watermark is not None else (), max_rows + 1)
    finally:
        conn.close()

    more = len(rows) > max_rows
    if more and not inc:
        raise ValueError(f"{cfg['table_name']} has more than {max_rows:,} rows. Choose an incremental column so "
                         "each pull lands the next batch, or raise DB_PULL_MAX_ROWS.")
    new_watermark = watermark
    if inc and rows:
        i = names.index(inc)
        if more:
            boundary, following = rows[max_rows - 1][i], rows[max_rows][i]
            rows = rows[:max_rows]
            if following == boundary:
                # The batch ends in the middle of rows that share one value, and "> watermark" would skip the rest
                # of them next time. Leave all of them for the next pull (unless the whole batch is that value).
                rows = [r for r in rows if r[i] != boundary] or rows
        new_watermark = rows[-1][i]
    return {"names": names, "rows": rows, "watermark": new_watermark, "more": more, "previous": watermark}


def _land(name: str, engine_key: str, data: bytes, schema: list[dict]) -> str:
    now = datetime.now(timezone.utc)
    directory = build_landing_dir(name, now)
    stored_path = f"{directory}/{now:%H%M%S}_{name}_db.parquet"
    client = databricks_service.get_workspace_client()
    client.files.create_directory(directory)
    client.files.upload(stored_path, io.BytesIO(data), overwrite=False)
    databricks_service.execute_statement(
        f"""INSERT INTO {uploads_table()}
              (upload_id, source_name, original_filename, stored_path, file_type, size_bytes, column_schema,
               uploaded_by, uploaded_at, status)
            VALUES (:id, :name, :file, :path, 'parquet', :size, :cols, :by, current_timestamp(), 'LANDED')""",
        {"id": str(uuid.uuid4()), "name": name, "file": f"{name}_{engine_key}.parquet", "path": stored_path,
         "size": len(data), "cols": json.dumps(schema), "by": UPLOADED_BY},
    )
    return stored_path


def _record_run(name: str, status: str, rows: int, error: str = "", watermark=None, set_watermark: bool = False) -> None:
    sets = "last_status = :status, last_rows = :rows, last_error = :error, last_pulled_at = current_timestamp()"
    params = {"name": name, "status": status, "rows": rows, "error": error[:500]}
    if set_watermark:
        sets += ", last_watermark = :wm"
        params["wm"] = dump_watermark(watermark)
    databricks_service.execute_statement(f"UPDATE {saved_table()} SET {sets} WHERE source_name = :name", params)


def _start_pipeline() -> dict:
    from app.services import pipeline_service

    try:
        run = pipeline_service.run_bronze_pipeline()
        return {"pipeline_update_id": run["update_id"], "pipeline_note": ""}
    except Exception as error:  # running already, not deployed yet...: the data is landed and the next run takes it
        return {"pipeline_update_id": None, "pipeline_note": f"The pipeline did not start: {db_drivers._short(error)}"}


def pull(source_name: str, run_pipeline: bool = True) -> dict:
    """Pull now: read new rows, land them as Parquet, register the source for Bronze and (optionally) run the pipeline."""
    from app.services import bronze_service

    cfg = get_saved(source_name)
    name = cfg["source_name"]
    try:
        result = _read(cfg, get_settings().db_pull_max_rows)
    except Exception as error:
        _record_run(name, "error", 0, db_drivers._short(error))
        raise
    out = {"source_name": name, "rows": len(result["rows"]), "more": result["more"],
           "watermark": None if result["watermark"] is None else str(_json_safe(result["watermark"])),
           "stored_path": None, "bronze_table": None, "pipeline_update_id": None, "pipeline_note": ""}
    if not result["rows"]:
        _record_run(name, "no new rows", 0)
        return {**out, "skipped": "no new rows"}
    data, schema = to_parquet(result["names"], result["rows"])
    out["stored_path"] = _land(name, cfg["engine"], data, schema)
    bronze = bronze_service.register_source(name)
    out["bronze_table"] = bronze["target_table"]
    _record_run(name, "ok", len(result["rows"]), watermark=result["watermark"],
                set_watermark=bool(cfg["incremental_column"]))
    if run_pipeline:
        out.update(_start_pipeline())
    return out


def is_due(cfg: dict, now: datetime) -> bool:
    if not cfg["on_schedule"]:
        return False
    last = cfg.get("last_pulled_at")
    if not last:
        return True
    if isinstance(last, str):
        last = datetime.fromisoformat(last)
    if last.tzinfo is None:
        last = last.replace(tzinfo=timezone.utc)
    return now - last >= timedelta(hours=int(cfg.get("refresh_hours") or 24)) - DUE_SLACK


def run_due(now: datetime | None = None) -> dict:
    """Called by the hourly workflow: pull every source that is due, then run the pipeline once if anything landed."""
    now = now or datetime.now(timezone.utc)
    results = []
    for cfg in list_saved():
        if not is_due(cfg, now):
            continue
        try:
            r = pull(cfg["source_name"], run_pipeline=False)
            results.append({"source_name": cfg["source_name"], "ok": True, "rows": r["rows"]})
        except Exception as error:  # one broken database doesn't stop the others
            logger.warning("Scheduled pull of %s failed: %s", cfg["source_name"], type(error).__name__)
            results.append({"source_name": cfg["source_name"], "ok": False, "error": db_drivers._short(error)})
    landed = sum(r.get("rows", 0) for r in results)
    pipeline = _start_pipeline() if landed else {"pipeline_update_id": None, "pipeline_note": ""}
    return {"checked_at": now.isoformat(), "pulled": results, "rows": landed, **pipeline,
            "failed": sum(1 for r in results if not r["ok"])}
