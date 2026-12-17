"""Database engines DataFlow can pull tables from, and how to talk to each one read-only.

Every driver is pure Python (pg8000, PyMySQL, python-tds), so the same code runs on Render and on a laptop
with no system libraries. DataFlow only ever sends SQL it builds itself: a SELECT of one table that was found
in information_schema, with its columns and the incremental filter. Names are checked against what the
database reported before they are quoted, and values always travel as driver parameters.

Read-only, three layers deep:
1. The user DataFlow logs in as should only have SELECT (see the README for the GRANT statements).
2. The session is switched to read-only where the engine supports it (PostgreSQL, MySQL, MariaDB).
3. The only statements sent are the SELECTs below.
"""
import ssl
from dataclasses import dataclass, field
from typing import Callable

import certifi

CONNECT_TIMEOUT = 15
QUERY_TIMEOUT_SECONDS = 300
FETCH_BATCH = 5000
TLS_MODES = ("verify", "require", "off")


@dataclass(frozen=True)
class Engine:
    key: str
    label: str
    port: int
    default_schema: str  # "" = the database itself is the schema (MySQL)
    quote: str
    connect: Callable = field(repr=False)
    setup: tuple[str, ...] = ()  # run once after connecting (read-only session, timeouts)
    limit_style: str = "limit"  # "limit" -> ... LIMIT n, "top" -> SELECT TOP n ...


def _ssl_context(tls: str):
    if tls == "off":
        return None
    context = ssl.create_default_context(cafile=certifi.where())
    if tls == "require":  # encrypted, but the server's certificate is not checked (self-signed servers)
        context.check_hostname = False
        context.verify_mode = ssl.CERT_NONE
    return context


def _connect_postgres(host, port, database, user, password, tls):
    import pg8000.dbapi

    conn = pg8000.dbapi.connect(host=host, port=port, database=database, user=user, password=password,
                                ssl_context=_ssl_context(tls), timeout=QUERY_TIMEOUT_SECONDS,
                                application_name="dataflow")
    conn.autocommit = True  # each SELECT runs in its own read-only transaction
    return conn


def _connect_mysql(host, port, database, user, password, tls):
    import pymysql

    context = _ssl_context(tls)
    return pymysql.connect(host=host, port=port, database=database, user=user, password=password,
                           ssl=context, connect_timeout=CONNECT_TIMEOUT, read_timeout=QUERY_TIMEOUT_SECONDS,
                           charset="utf8mb4", autocommit=True, program_name="dataflow")


def _connect_sqlserver(host, port, database, user, password, tls):
    import pytds

    return pytds.connect(server=host, port=port, database=database, user=user, password=password,
                         timeout=QUERY_TIMEOUT_SECONDS, login_timeout=CONNECT_TIMEOUT, autocommit=True,
                         cafile=None if tls == "off" else certifi.where(), validate_host=tls == "verify",
                         readonly=True, appname="dataflow", bytes_to_unicode=True)


ENGINES = {
    e.key: e for e in [
        Engine("postgresql", "PostgreSQL", 5432, "public", '"', _connect_postgres,
               ("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY",
                f"SET statement_timeout = {QUERY_TIMEOUT_SECONDS * 1000}")),
        Engine("mysql", "MySQL", 3306, "", "`", _connect_mysql,
               ("SET SESSION TRANSACTION READ ONLY",)),
        Engine("mariadb", "MariaDB", 3306, "", "`", _connect_mysql,
               ("SET SESSION TRANSACTION READ ONLY",)),
        Engine("sqlserver", "SQL Server / Azure SQL", 1433, "dbo", '"', _connect_sqlserver,
               ("SET LOCK_TIMEOUT 30000",), limit_style="top"),
    ]
}


def engine(key: str) -> Engine:
    if key not in ENGINES:
        raise ValueError(f"Unknown database type '{key}'. Use one of: {', '.join(ENGINES)}.")
    return ENGINES[key]


def describe_engines() -> list[dict]:
    return [{"key": e.key, "label": e.label, "port": e.port, "default_schema": e.default_schema,
             "session_read_only": e.key != "sqlserver"} for e in ENGINES.values()]


def open_connection(engine_key: str, host: str, port: int, database: str, user: str, password: str, tls: str):
    e = engine(engine_key)
    if tls not in TLS_MODES:
        raise ValueError("TLS must be verify, require or off.")
    try:
        conn = e.connect(host, port, database, user, password, tls)
    except Exception as error:  # driver errors carry the server's message (never the password)
        raise ValueError(f"Could not connect to {e.label} at {host}:{port}: {_short(error)}") from None
    cur = conn.cursor()
    for statement in e.setup:
        try:
            cur.execute(statement)
        except Exception:
            if "READ ONLY" in statement:  # the read-only switch is required; timeouts are best effort
                conn.close()
                raise ValueError(f"{e.label} refused to switch the session to read-only.") from None
    if e.key in ("mysql", "mariadb"):  # per-statement time limits have different names on the two engines
        for statement in (f"SET SESSION MAX_EXECUTION_TIME = {QUERY_TIMEOUT_SECONDS * 1000}",
                          f"SET SESSION max_statement_time = {QUERY_TIMEOUT_SECONDS}"):
            try:
                cur.execute(statement)
            except Exception:
                pass
    cur.close()
    return conn


def _short(error: Exception) -> str:
    text = " ".join(str(error).split()) or type(error).__name__
    return text[:300]


# ---------- identifiers ----------
def quote(engine_key: str, name: str) -> str:
    """Quote a name that the database itself reported (never free text from the browser)."""
    if not name or len(name) > 128 or any(ord(c) < 32 for c in name):
        raise ValueError(f"Unsupported name: {name!r}")
    q = engine(engine_key).quote
    return f"{q}{name.replace(q, q + q)}{q}"


def qualified(engine_key: str, schema: str, table: str) -> str:
    return f"{quote(engine_key, schema)}.{quote(engine_key, table)}" if schema else quote(engine_key, table)


# ---------- discovery ----------
def list_tables(conn, engine_key: str, database: str) -> list[dict]:
    """Tables and views the login can read. MySQL calls the database a schema, so only that one is listed."""
    if engine_key in ("mysql", "mariadb"):
        sql = ("SELECT table_schema, table_name, table_type FROM information_schema.tables "
               "WHERE table_schema = %s ORDER BY table_name")
        params = (database,)
    else:
        sql = ("SELECT table_schema, table_name, table_type FROM information_schema.tables "
               "WHERE table_schema NOT IN ('information_schema', 'pg_catalog', 'sys') "
               "AND table_schema NOT LIKE 'pg_toast%%' AND table_schema NOT LIKE 'pg_temp%%' "
               "ORDER BY table_schema, table_name")
        params = ()
    rows = _all(conn, sql, params)
    schema_too = engine_key not in ("mysql", "mariadb")
    return [{"schema": r[0] if schema_too else "", "table": r[1],
             "kind": "view" if "VIEW" in str(r[2]).upper() else "table"} for r in rows[:2000]]


def list_columns(conn, engine_key: str, database: str, schema: str, table: str) -> list[dict]:
    sql = ("SELECT column_name, data_type FROM information_schema.columns "
           "WHERE table_schema = %s AND table_name = %s ORDER BY ordinal_position")
    rows = _all(conn, sql, (schema if schema else database, table))
    return [{"name": r[0], "type": str(r[1]).lower()} for r in rows]


INCREMENTAL_TYPES = ("int", "serial", "numeric", "decimal", "date", "time", "rowversion", "float", "double", "real")


def incremental_candidates(columns: list[dict]) -> list[str]:
    """Columns that only grow (ids, timestamps): good for pulling just the new rows."""
    return [c["name"] for c in columns if any(t in c["type"] for t in INCREMENTAL_TYPES)
            and "interval" not in c["type"]]


def _all(conn, sql: str, params: tuple = ()) -> list:
    cur = conn.cursor()
    try:
        cur.execute(sql, params)
        return list(cur.fetchall())
    finally:
        cur.close()


# ---------- the pull ----------
def build_select(engine_key: str, schema: str, table: str, columns: list[str], incremental: str = "",
                 has_watermark: bool = False, limit: int = 1000) -> str:
    e = engine(engine_key)
    cols = ", ".join(quote(engine_key, c) for c in columns)
    top = f"TOP {int(limit)} " if e.limit_style == "top" else ""
    sql = f"SELECT {top}{cols} FROM {qualified(engine_key, schema, table)}"
    if incremental:
        inc = quote(engine_key, incremental)
        sql += f" WHERE {inc} IS NOT NULL" + (f" AND {inc} > %s" if has_watermark else "") + f" ORDER BY {inc}"
    if e.limit_style == "limit":
        sql += f" LIMIT {int(limit)}"
    return sql


def fetch(conn, sql: str, params: tuple = (), max_rows: int = 100_000) -> tuple[list[str], list[tuple]]:
    cur = conn.cursor()
    try:
        cur.execute(sql, params)
        names = [d[0] for d in cur.description]
        rows: list[tuple] = []
        while len(rows) < max_rows:
            batch = cur.fetchmany(min(FETCH_BATCH, max_rows - len(rows)))
            if not batch:
                break
            rows.extend(tuple(r) for r in batch)
        return names, rows
    finally:
        cur.close()
