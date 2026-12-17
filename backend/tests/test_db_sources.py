"""Database connectors: read-only SQL, logins in the secret scope, Parquet landing, watermarks and scheduled pulls.

Databricks is faked in memory. The databases are faked too, except in the two live tests at the bottom, which run
against a real PostgreSQL / MySQL when DATAFLOW_TEST_POSTGRES / DATAFLOW_TEST_MYSQL are set, e.g.
  DATAFLOW_TEST_POSTGRES="postgresql://dataflow_reader:pass@127.0.0.1:5432/shop?schema=sales&table=orders&inc=order_id"
"""
import base64
import io
import json
import os
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from urllib.parse import parse_qs, urlsplit

import pyarrow.parquet as pq
import pytest
from databricks.sdk.errors import NotFound
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.services import bronze_service, db_drivers, db_source_service as svc, pipeline_service

PUBLIC = [(2, 1, 6, "", ("93.184.216.34", 5432))]
REAL_GETADDRINFO = svc.socket.getaddrinfo


# ---------- an in-memory Databricks ----------
class FakeSecrets:
    def __init__(self):
        self.store = {}

    def create_scope(self, scope):
        pass

    def put_secret(self, scope, key, string_value):
        self.store[(scope, key)] = string_value

    def get_secret(self, scope, key):
        if (scope, key) not in self.store:
            raise NotFound("no secret")
        return type("S", (), {"value": base64.b64encode(self.store[(scope, key)].encode()).decode()})

    def delete_secret(self, scope, key):
        if self.store.pop((scope, key), None) is None:
            raise NotFound("no secret")


class FakeFiles:
    def __init__(self):
        self.store = {}

    def create_directory(self, path):
        pass

    def upload(self, path, data, overwrite=False):
        self.store[path] = data.read()


class FakeDatabricks:
    def __init__(self):
        self.sources: dict[str, dict] = {}
        self.uploads: list[dict] = []
        self.statements: list[tuple[str, dict]] = []
        self.secrets, self.files = FakeSecrets(), FakeFiles()
        self.registered, self.pipeline_runs = [], 0

    def execute(self, sql, params=None):
        p = dict(params or {})
        self.statements.append((sql, p))
        verb = sql.split()[0]
        if verb == "MERGE":
            old = self.sources.get(p["name"], {})
            self.sources[p["name"]] = {
                **old, "source_name": p["name"], "engine": p["engine"], "host": p["host"], "port": p["port"],
                "database_name": p["db"], "tls": p["tls"], "schema_name": p["schema"], "table_name": p["table"],
                "columns_json": p["cols"], "incremental_column": p["inc"], "refresh_hours": p["hours"],
                "on_schedule": p["on"], "last_watermark": old.get("last_watermark") if p["keep"] else None}
        elif verb == "UPDATE":
            row = self.sources[p["name"]]
            for key, column in (("on", "on_schedule"), ("hours", "refresh_hours"), ("status", "last_status"),
                                ("rows", "last_rows"), ("error", "last_error"), ("wm", "last_watermark")):
                if key in p:
                    row[column] = p[key]
            if "last_watermark = NULL" in sql:
                row["last_watermark"] = None
            if "last_pulled_at" in sql:
                row["last_pulled_at"] = datetime.now(timezone.utc)
        elif verb == "DELETE":
            self.sources.pop(p["name"], None)
        elif verb == "INSERT":
            self.uploads.append(p)

    def query(self, sql, params=None, max_rows=1000):
        p = params or {}
        if "COUNT(*) AS n" in sql:
            return [{"n": sum(1 for u in self.uploads if u["name"] == p["name"] and u["by"] != p["by"])}]
        if "name" in p:
            return [dict(self.sources[p["name"]])] if p["name"] in self.sources else []
        return [dict(r) for _, r in sorted(self.sources.items())]


@pytest.fixture
def dbx(monkeypatch):
    fake = FakeDatabricks()
    client = type("C", (), {"secrets": fake.secrets, "files": fake.files})()
    monkeypatch.setattr(svc.databricks_service, "execute_statement", fake.execute)
    monkeypatch.setattr(svc.databricks_service, "query_rows", fake.query)
    monkeypatch.setattr(svc.databricks_service, "get_workspace_client", lambda: client)

    def register(name, reader_options=None):
        fake.registered.append(name)
        return {"target_table": f"dataflow.bronze.{name}"}

    def run_pipeline(full_refresh=False):
        fake.pipeline_runs += 1
        return {"update_id": f"u{fake.pipeline_runs}"}

    monkeypatch.setattr(bronze_service, "register_source", register)
    monkeypatch.setattr(pipeline_service, "run_bronze_pipeline", run_pipeline)
    monkeypatch.setattr(svc.socket, "getaddrinfo", lambda *a, **k: PUBLIC)
    return fake


# ---------- a fake database (DB-API shaped) ----------
ORDERS = [{"name": "order_id", "type": "integer"}, {"name": "Unit Price", "type": "numeric"},
          {"name": "updated_at", "type": "timestamp without time zone"}, {"name": "meta", "type": "jsonb"}]


def order_rows(n, start=1):
    return [(i, Decimal(f"{i}.50"), datetime(2026, 12, 16) + timedelta(minutes=i), {"n": i}) for i in range(start, start + n)]


class FakeCursor:
    def __init__(self, db):
        self.db, self.description, self._rows = db, None, []

    def execute(self, sql, params=()):
        self.db.sent.append((sql, tuple(params)))
        if "information_schema.columns" in sql:
            self._rows = [(c["name"], c["type"]) for c in ORDERS] if params[1] == "orders" else []
        elif "information_schema.tables" in sql:
            self._rows = [("sales", "orders", "BASE TABLE"), ("public", "big_orders", "VIEW")]
        elif sql.startswith("SELECT"):
            rows = self.db.rows
            if params:
                rows = [r for r in rows if r[0] > params[0]]
            limit = int(sql.rsplit("LIMIT", 1)[1]) if "LIMIT" in sql else len(rows)
            self.description = [(c["name"],) for c in ORDERS]
            self._rows = rows[:limit]
        else:
            self._rows = []

    def fetchall(self):
        return self._rows

    def fetchmany(self, n):
        out, self._rows = self._rows[:n], self._rows[n:]
        return out

    def close(self):
        pass


class FakeDb:
    def __init__(self, rows):
        self.rows, self.sent, self.logins = rows, [], []

    def cursor(self):
        return FakeCursor(self)

    def close(self):
        pass


@pytest.fixture
def pg(monkeypatch):
    db = FakeDb(order_rows(25))

    def connect(engine_key, host, port, database, user, password, tls):
        db.logins.append((user, password))
        conn = db
        cur = conn.cursor()
        for statement in db_drivers.engine(engine_key).setup:
            cur.execute(statement)
        return conn

    monkeypatch.setattr(svc.db_drivers, "open_connection", connect)
    return db


CONN = {"engine": "postgresql", "host": "db.example.com", "port": 5432, "database": "shop", "user": "reader",
        "password": "s3cret-pw", "tls": "verify"}


# ---------- SQL building ----------
def test_select_is_quoted_per_engine_and_values_are_parameters():
    pg_sql = db_drivers.build_select("postgresql", "sales", "orders", ["order_id", 'odd"name'], "order_id", True, 101)
    assert pg_sql == ('SELECT "order_id", "odd""name" FROM "sales"."orders" WHERE "order_id" IS NOT NULL '
                      'AND "order_id" > %s ORDER BY "order_id" LIMIT 101')
    my_sql = db_drivers.build_select("mysql", "", "orders", ["weird name"], limit=10)
    assert my_sql == "SELECT `weird name` FROM `orders` LIMIT 10"
    ms_sql = db_drivers.build_select("sqlserver", "dbo", "orders", ["id"], "id", False, 5)
    assert ms_sql == 'SELECT TOP 5 "id" FROM "dbo"."orders" WHERE "id" IS NOT NULL ORDER BY "id"'


def test_quote_rejects_control_characters_and_unknown_engines():
    with pytest.raises(ValueError):
        db_drivers.quote("postgresql", "orders\x00; DROP TABLE x")
    with pytest.raises(ValueError, match="Unknown database type"):
        db_drivers.engine("oracle")


def test_sessions_are_switched_to_read_only():
    for key in ("postgresql", "mysql", "mariadb"):
        assert any("READ ONLY" in s for s in db_drivers.engine(key).setup)
    assert [e["key"] for e in db_drivers.describe_engines()] == ["postgresql", "mysql", "mariadb", "sqlserver"]


def test_incremental_candidates_are_ids_and_timestamps():
    assert db_drivers.incremental_candidates(ORDERS) == ["order_id", "Unit Price", "updated_at"]


# ---------- host checks ----------
def test_private_hosts_are_blocked_unless_allowed(monkeypatch):
    monkeypatch.setattr(svc.socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("10.0.0.5", 5432))])
    with pytest.raises(ValueError, match="private or internal"):
        svc.check_host("db.internal", 5432)
    with pytest.raises(ValueError, match="Host"):
        svc.check_host("https://db.example.com", 5432)
    monkeypatch.setattr(get_settings(), "db_allow_private_hosts", True)
    assert svc.check_host("localhost", 5432) == "localhost"


# ---------- values ----------
def test_parquet_keeps_types_and_cleans_names():
    data, schema = svc.to_parquet(["order_id", "Unit Price", "unit price", "meta", "empty"],
                                  [(1, Decimal("1.50"), "x", {"a": 1}, None), (2, Decimal("2.25"), "y", None, None)])
    table = pq.read_table(io.BytesIO(data))
    assert table.column_names == ["order_id", "unit_price", "unit_price_2", "meta", "empty"]
    assert str(table.schema.field("unit_price").type).startswith("decimal")
    assert table.column("meta").to_pylist() == ['{"a": 1}', None]
    assert [f["name"] for f in schema] == table.column_names


def test_watermarks_keep_their_type():
    for value in (42, Decimal("10.5"), datetime(2026, 12, 16, 8, 30, tzinfo=timezone.utc), date(2026, 1, 2), "abc"):
        assert svc.load_watermark(svc.dump_watermark(value)) == value
    assert svc.load_watermark(None) is None and svc.load_watermark("not json") is None


# ---------- save, pull, schedule ----------
def test_save_keeps_the_login_in_the_secret_scope_only(dbx, pg):
    saved = svc.save("shop_orders", CONN, "sales", "orders", incremental_column="order_id", refresh_hours=1)
    assert saved["table_name"] == "orders" and saved["on_schedule"] is True
    assert json.loads(dbx.secrets.store[("dataflow", "db_dataflow_shop_orders")]) == {"user": "reader", "password": "s3cret-pw"}
    assert not any("s3cret-pw" in json.dumps(p, default=str) for _, p in dbx.statements)
    # saving again without a password keeps the stored login
    svc.save("shop_orders", {**CONN, "password": ""}, "sales", "orders", incremental_column="order_id")
    assert pg.logins[-1] == ("reader", "s3cret-pw")


def test_save_rejects_unknown_tables_and_columns(dbx, pg):
    with pytest.raises(ValueError, match="not found"):
        svc.save("shop_orders", CONN, "sales", "missing")
    with pytest.raises(ValueError, match="not a column"):
        svc.save("shop_orders", CONN, "sales", "orders", incremental_column="nope")
    with pytest.raises(ValueError, match="Refresh every"):
        svc.save("shop_orders", CONN, "sales", "orders", refresh_hours=5)


def test_save_never_repoints_a_saved_source_at_another_table(dbx, pg):
    svc.save("shop_orders", CONN, "sales", "orders")
    with pytest.raises(ValueError, match="already pulls orders from db.example.com/shop"):
        svc.save("shop_orders", {**CONN, "engine": "mariadb", "host": "other.example.com"}, "", "orders")
    svc.save("shop_orders", CONN, "sales", "orders", refresh_hours=6)  # same table: settings can change


def test_save_refuses_a_name_used_by_a_file_source(dbx, pg):
    dbx.uploads.append({"name": "orders", "by": "local_user"})
    with pytest.raises(ValueError, match="already a file or API source"):
        svc.save("orders", CONN, "sales", "orders")


def test_incremental_pull_lands_parquet_and_only_new_rows(dbx, pg, monkeypatch):
    svc.save("shop_orders", CONN, "sales", "orders", incremental_column="order_id")
    first = svc.pull("shop_orders")
    assert first["rows"] == 25 and first["watermark"] == "25" and first["pipeline_update_id"] == "u1"
    assert first["bronze_table"] == "dataflow.bronze.shop_orders" and dbx.registered == ["shop_orders"]
    landed = pq.read_table(io.BytesIO(dbx.files.store[first["stored_path"]]))
    assert landed.num_rows == 25 and "unit_price" in landed.column_names
    assert first["stored_path"].endswith("_shop_orders_db.parquet") and dbx.uploads[-1]["by"] == "db_connector"
    assert any("READ ONLY" in sql for sql, _ in pg.sent)
    assert all(sql.startswith(("SET", "SELECT")) for sql, _ in pg.sent)  # nothing but reads ever reaches the database

    pg.rows += order_rows(3, start=26)
    second = svc.pull("shop_orders", run_pipeline=False)
    assert second["rows"] == 3 and second["watermark"] == "28" and dbx.pipeline_runs == 1
    assert pg.sent[-1][1] == (25,)

    third = svc.pull("shop_orders")
    assert third["skipped"] == "no new rows" and dbx.sources["shop_orders"]["last_status"] == "no new rows"

    svc.reset_watermark("shop_orders")
    assert svc.pull("shop_orders", run_pipeline=False)["rows"] == 28


def test_a_backlog_lands_in_batches_without_losing_ties(dbx, pg, monkeypatch):
    monkeypatch.setattr(get_settings(), "db_pull_max_rows", 10)
    pg.rows = order_rows(30)
    svc.save("shop_orders", CONN, "sales", "orders", incremental_column="order_id")
    got = [svc.pull("shop_orders", run_pipeline=False) for _ in range(4)]
    assert [g["rows"] for g in got] == [10, 10, 10, 0]
    assert got[0]["more"] is True and got[2]["watermark"] == "30"


def test_a_batch_never_splits_rows_that_share_the_incremental_value(dbx, pg, monkeypatch):
    monkeypatch.setattr(get_settings(), "db_pull_max_rows", 10)
    same = datetime(2026, 12, 16, 9, 0)
    pg.rows = [(i, Decimal("1"), same if 8 <= i <= 12 else datetime(2026, 12, 16, 8, i), {}) for i in range(1, 8)] + \
              [(i, Decimal("1"), same, {}) for i in range(8, 13)] + \
              [(i, Decimal("1"), datetime(2026, 12, 16, 10, i), {}) for i in range(13, 16)]
    pg.rows = [(r[2], r[1], r[2], r[3]) for r in pg.rows]  # order and filter by the timestamp (first column)
    svc.save("shop_orders", CONN, "sales", "orders", incremental_column="order_id")
    sizes = [svc.pull("shop_orders", run_pipeline=False)["rows"] for _ in range(3)]
    assert sizes == [7, 8, 0]  # rows 8 to 12 share 09:00 and land together in the second pull


def test_full_copy_without_incremental_column_has_a_limit(dbx, pg, monkeypatch):
    svc.save("shop_orders", CONN, "sales", "orders")
    assert svc.pull("shop_orders", run_pipeline=False)["rows"] == 25
    assert svc.pull("shop_orders", run_pipeline=False)["rows"] == 25  # a full copy every time
    monkeypatch.setattr(get_settings(), "db_pull_max_rows", 10)
    with pytest.raises(ValueError, match="Choose an incremental column"):
        svc.pull("shop_orders")
    assert dbx.sources["shop_orders"]["last_status"] == "error"


def test_scheduled_run_pulls_only_due_sources_and_runs_the_pipeline_once(dbx, pg):
    svc.save("hourly", CONN, "sales", "orders", incremental_column="order_id", refresh_hours=1)
    svc.save("daily", CONN, "sales", "orders", incremental_column="order_id", refresh_hours=24)
    svc.save("off", CONN, "sales", "orders", on_schedule=False)
    first = svc.run_due()
    assert sorted(r["source_name"] for r in first["pulled"]) == ["daily", "hourly"]
    assert first["rows"] == 50 and dbx.pipeline_runs == 1

    later = datetime.now(timezone.utc) + timedelta(minutes=55)  # the next hourly call, a little early
    pg.rows += order_rows(2, start=26)
    second = svc.run_due(later)
    assert [r["source_name"] for r in second["pulled"]] == ["hourly"] and second["rows"] == 2
    assert dbx.pipeline_runs == 2
    assert [r["source_name"] for r in svc.run_due()["pulled"]] == []  # right after a pull nothing is due


def test_a_failing_source_does_not_stop_the_others(dbx, pg, monkeypatch):
    svc.save("a_good", CONN, "sales", "orders")
    svc.save("b_bad", CONN, "sales", "orders")
    real = svc._read

    def read(cfg, max_rows):
        if cfg["source_name"] == "b_bad":
            raise ValueError("Could not connect to PostgreSQL at db.example.com:5432: timeout")
        return real(cfg, max_rows)

    monkeypatch.setattr(svc, "_read", read)
    result = svc.run_due()
    assert result["failed"] == 1 and result["rows"] == 25 and dbx.pipeline_runs == 1
    assert dbx.sources["b_bad"]["last_status"] == "error"


def test_remove_forgets_settings_and_login(dbx, pg):
    svc.save("shop_orders", CONN, "sales", "orders")
    svc.remove("shop_orders")
    assert "shop_orders" not in dbx.sources and not dbx.secrets.store
    svc.remove("never_saved", missing_ok=True)


def test_is_due():
    now = datetime(2026, 12, 17, 6, 0, tzinfo=timezone.utc)
    cfg = {"on_schedule": True, "refresh_hours": 6, "last_pulled_at": None}
    assert svc.is_due(cfg, now)
    assert not svc.is_due({**cfg, "last_pulled_at": datetime(2026, 12, 17, 1, 0)}, now)
    assert svc.is_due({**cfg, "last_pulled_at": datetime(2026, 12, 17, 0, 5)}, now)
    assert not svc.is_due({**cfg, "on_schedule": False}, now)


# ---------- the API ----------
@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(get_settings(), "app_password", "")
    from app.main import app

    return TestClient(app)


def test_cron_endpoint_needs_the_secret(client, monkeypatch, dbx, pg):
    monkeypatch.setattr(get_settings(), "cron_secret", type(get_settings().cron_secret)(""))
    assert client.post("/api/cron/db-pulls", headers={"X-DataFlow-Cron": "x"}).status_code == 404  # off when unset
    secret = "c" * 40
    monkeypatch.setattr(get_settings(), "cron_secret", type(get_settings().cron_secret)(secret))
    assert client.post("/api/cron/db-pulls", headers={"X-DataFlow-Cron": "wrong"}).status_code == 404
    assert client.post("/api/cron/db-pulls").status_code == 404
    ok = client.post("/api/cron/db-pulls", headers={"X-DataFlow-Cron": secret})
    assert ok.status_code == 200 and ok.json()["pulled"] == []
    assert client.post("/api/cron/db-pulls?catalog=bad-name", headers={"X-DataFlow-Cron": secret}).status_code == 400


def test_api_never_returns_the_password(client, dbx, pg):
    r = client.put("/api/db-sources/saved/shop_orders",
                   json={"connection": CONN, "schema_name": "sales", "table": "orders", "incremental_column": "order_id"})
    assert r.status_code == 200 and "s3cret-pw" not in r.text
    assert client.get("/api/db-sources/saved").json()[0]["source_name"] == "shop_orders"
    tables = client.post("/api/db-sources/browse", json={"connection": CONN}).json()
    assert tables["count"] == 2 and tables["tables"][1] == {"schema": "public", "table": "big_orders", "kind": "view"}
    preview = client.post("/api/db-sources/preview", json={"connection": CONN, "schema_name": "sales", "table": "orders"}).json()
    assert len(preview["rows"]) == 10 and preview["rows"][0]["Unit Price"] == "1.50"
    assert client.post("/api/db-sources/browse", json={"connection": {**CONN, "engine": "oracle"}}).status_code == 422
    pulled = client.post("/api/db-sources/saved/shop_orders/pull", json={"run_pipeline": False})
    assert pulled.status_code == 201 and pulled.json()["rows"] == 25
    assert client.patch("/api/db-sources/saved/shop_orders", json={"refresh_hours": 6}).json()["refresh_hours"] == 6


# ---------- live databases (skipped unless the env vars are set) ----------
def _live(env: str):
    url = os.environ.get(env)
    if not url:
        pytest.skip(f"{env} is not set")
    parts = urlsplit(url)
    q = {k: v[0] for k, v in parse_qs(parts.query).items()}
    conn = {"engine": parts.scheme, "host": parts.hostname, "port": parts.port, "database": parts.path.lstrip("/"),
            "user": parts.username, "password": parts.password, "tls": q.get("tls", "off")}
    return conn, q


@pytest.mark.parametrize("env", ["DATAFLOW_TEST_POSTGRES", "DATAFLOW_TEST_MYSQL"])
def test_live_database(env, dbx, monkeypatch):
    conn, q = _live(env)
    monkeypatch.setattr(get_settings(), "db_allow_private_hosts", True)
    monkeypatch.setattr(svc.socket, "getaddrinfo", REAL_GETADDRINFO)  # the drivers resolve the real host
    tables = svc.browse(conn)["tables"]
    assert any(t["table"] == q["table"] for t in tables)
    preview = svc.preview(conn, q.get("schema", ""), q["table"])
    assert preview["rows"] and q["inc"] in preview["incremental_candidates"]
    svc.save("live_orders", conn, q.get("schema", ""), q["table"], incremental_column=q["inc"])
    first = svc.pull("live_orders", run_pipeline=False)
    table = pq.read_table(io.BytesIO(dbx.files.store[first["stored_path"]]))
    assert first["rows"] == table.num_rows > 0
    assert svc.pull("live_orders", run_pipeline=False)["skipped"] == "no new rows"
    # the session really is read-only: a write through the same kind of connection fails
    raw = db_drivers.open_connection(conn["engine"], conn["host"], conn["port"], conn["database"], conn["user"],
                                     conn["password"], conn["tls"])
    cur = raw.cursor()
    with pytest.raises(Exception):
        cur.execute("CREATE TABLE dataflow_should_fail (x int)")
    raw.close()
