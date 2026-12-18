"""SQL Editor: read-only check over every catalog, row cap, values, catalog browser and saved queries.
Databricks is faked; nothing here talks to a workspace."""
import re
from datetime import date, datetime
from decimal import Decimal

import numpy as np
import pytest
from databricks.sql.exc import ServerOperationError
from fastapi.testclient import TestClient

from app.core.ai_sql_guard import UnsafeSQL, parse_editor_query
from app.core.auth import create_token
from app.core.config import get_settings
from app.services import sql_editor_service as svc


# ---------- the read-only check ----------
@pytest.mark.parametrize("sql", [
    "SELECT * FROM crm.sales.orders",
    "SELECT o.id, r.name FROM main.default.orders o JOIN other_cat.ref.regions r ON o.r = r.id",
    "WITH x AS (SELECT 1 AS a) SELECT * FROM x",
    "SELECT 1 UNION ALL SELECT 2",
    "SELECT * FROM system.billing.usage",
    "-- top customers\nSELECT * FROM dataflow.gold.sales /* note */ LIMIT 5;",
])
def test_read_queries_over_any_catalog_are_allowed(sql):
    parse_editor_query(sql, "dataflow")


@pytest.mark.parametrize("sql, message", [
    ("DROP TABLE dataflow.silver.orders", "read-only"),
    ("DELETE FROM dataflow.silver.orders", "read-only"),
    ("INSERT INTO a.b.c SELECT 1", "read-only"),
    ("CREATE TABLE a.b.c AS SELECT 1", "read-only"),
    ("UPDATE a.b.c SET x = 1", "read-only"),
    ("SELECT 1; DROP TABLE a.b.c", "one statement"),
    ("SELECT * FROM read_files('/Volumes/x')", "not allowed"),
    ("SELECT secret('scope', 'key')", "not allowed"),
    ("SELECT * FROM orders", "ambiguous"),
    ("", "empty"),
    ("SELEC 1 FROM", "parsed"),
])
def test_anything_else_is_refused(sql, message):
    with pytest.raises(UnsafeSQL, match=message):
        parse_editor_query(sql, "dataflow")


def test_two_part_names_use_the_project_catalog_and_comments_do_not_run():
    sql, written = svc.checked_sql("-- hello\nSELECT * FROM gold.sales_by_city")
    assert "`dataflow`.`gold`.`sales_by_city`" in sql or "dataflow.gold.sales_by_city" in sql
    assert "hello" not in sql and written is None and sql.endswith("LIMIT 1001")


def test_a_small_limit_is_kept_and_a_big_one_is_capped():
    assert svc.checked_sql("SELECT * FROM a.b.c LIMIT 10")[0].endswith("LIMIT 10")
    sql, written = svc.checked_sql("SELECT * FROM a.b.c LIMIT 50000")
    assert sql.endswith("LIMIT 1001") and written == 50000


# ---------- running ----------
@pytest.fixture
def warehouse(monkeypatch):
    calls = []

    def run_select(statement, timeout, max_rows):
        calls.append((statement, timeout, max_rows))
        rows = [[i, Decimal("1.50"), datetime(2026, 12, 18, 7, 30), date(2026, 1, 1), np.array([1, 2]), None, b"\x01"]
                for i in range(1005)]
        return {"columns": [{"name": n, "type": t} for n, t in [("id", "int"), ("amount", "decimal"), ("ts", "timestamp"),
                                                               ("d", "date"), ("tags", "array"), ("id", "string"), ("raw", "binary")]],
                "rows": rows[:max_rows]}

    monkeypatch.setattr(svc.databricks_service, "run_select", run_select)
    return calls


def test_run_caps_rows_and_makes_values_json_safe(warehouse):
    out = svc.run("SELECT * FROM dataflow.gold.sales")
    assert out["row_count"] == 1000 and out["truncated"] is True and out["max_rows"] == 1000
    assert [c["name"] for c in out["columns"]] == ["id", "amount", "ts", "d", "tags", "id", "raw"]  # duplicates kept
    assert out["rows"][1] == [1, 1.5, "2026-12-18T07:30:00", "2026-01-01", [1, 2], None, "0x01"]
    assert warehouse[0][1:] == (120, 1001)


def test_databricks_errors_come_back_as_messages(monkeypatch):
    def fail(*a, **k):
        raise ServerOperationError("[UNRESOLVED_COLUMN.WITH_SUGGESTION] A column `regin` cannot be resolved. "
                                   "Did you mean `region`? SQLSTATE: 42703; line 1, pos 7")

    monkeypatch.setattr(svc.databricks_service, "run_select", fail)
    with pytest.raises(ValueError, match=r"regin.*line 1, pos 7"):
        svc.run("SELECT regin FROM dataflow.gold.sales")


def test_format_keeps_comments():
    pretty = svc.format_sql("select a,b from x.y.z where a>1 -- big ones")
    assert pretty.startswith("SELECT") and "\n" in pretty and "big ones" in pretty
    with pytest.raises(UnsafeSQL):
        svc.format_sql("SELECT FROM WHERE (")


# ---------- catalog browser ----------
class _Obj:
    def __init__(self, **kw):
        self.__dict__.update(kw)


def test_catalog_browser(monkeypatch):
    kind = lambda v: _Obj(value=v)  # noqa: E731
    client = _Obj(tables=_Obj(
        list=lambda **kw: [_Obj(name="orders", table_type=kind("MANAGED")), _Obj(name="v_orders", table_type=kind("VIEW"))],
        get=lambda full: _Obj(columns=[_Obj(name="id", type_text="INT"), _Obj(name="amount", type_text="DECIMAL(10,2)")]),
    ))
    monkeypatch.setattr(svc.databricks_service, "get_workspace_client", lambda: client)
    assert svc.tables("crm", "sales") == [{"name": "orders", "kind": "table"}, {"name": "v_orders", "kind": "view"}]
    assert svc.columns("crm", "sales", "orders") == [{"name": "id", "type": "int"}, {"name": "amount", "type": "decimal(10,2)"}]
    with pytest.raises(ValueError):
        svc.columns("crm", "sa\x01les", "orders")


# ---------- saved queries ----------
@pytest.fixture
def saved(monkeypatch):
    store = {}

    def execute(sql, params=None):
        p = params or {}
        if sql.lstrip().startswith("MERGE"):
            store[p["name"]] = p["sql"]
        elif sql.lstrip().startswith("DELETE"):
            store.pop(p["name"], None)

    def query(sql, params=None, max_rows=1000):
        if "COUNT(*)" in sql:
            return [{"n": int(params["name"] in store)}]
        return [{"name": k, "sql_text": v, "updated_at": datetime(2026, 12, 18)} for k, v in sorted(store.items())]

    monkeypatch.setattr(svc.databricks_service, "execute_statement", execute)
    monkeypatch.setattr(svc.databricks_service, "query_rows", query)
    return store


def test_saved_queries(saved):
    svc.save("Top cities", "SELECT * FROM gold.sales_by_city -- draft")
    svc.save("Top cities", "SELECT * FROM gold.sales_by_city LIMIT 5")
    assert svc.list_saved() == [{"name": "Top cities", "sql": "SELECT * FROM gold.sales_by_city LIMIT 5",
                                 "updated_at": "2026-12-18T00:00:00"}]
    with pytest.raises(ValueError, match="Query name"):
        svc.save("bad/name", "SELECT 1")
    svc.delete_saved("Top cities")
    assert saved == {}


# ---------- several statements ----------
def test_split_runs_statements_in_order_and_ignores_semicolons_in_strings_and_comments():
    text = ("-- notes; not a statement\nSELECT * FROM dataflow.bronze.products;\n"
            "SELECT ';' AS x FROM orders_cat.s.orders /* ; */;\n\n-- trailing comment only")
    assert svc.split(text) == [
        {"sql": "-- notes; not a statement\nSELECT * FROM dataflow.bronze.products", "line": 2},
        {"sql": "SELECT ';' AS x FROM orders_cat.s.orders /* ; */", "line": 3},
    ]
    assert svc.split("SELECT 1") == [{"sql": "SELECT 1", "line": 1}]


@pytest.mark.parametrize("sql, message", [
    ("SELECT 1;\nDROP TABLE a.b.c", "Statement 2 (line 2)"),
    ("SELECT 1; SELECT * FROM orders", "ambiguous"),
    ("DROP TABLE a.b.c", "read-only"),
    ("-- nothing here;", "empty"),
    ("SELECT 'open", "could not be read"),
    (";".join(["SELECT 1"] * 21), "at most 20"),
])
def test_split_checks_every_statement_before_anything_runs(sql, message):
    with pytest.raises(UnsafeSQL, match=re.escape(message)):
        svc.split(sql)


# ---------- API ----------
def test_api_and_guests(monkeypatch, warehouse):
    s = get_settings()
    monkeypatch.setattr(s, "app_password", "pw")
    monkeypatch.setattr(s, "auth_secret", "s" * 40)
    monkeypatch.setattr(s, "allow_guest", True)
    from app.main import app

    client = TestClient(app)
    admin = {"Authorization": f"Bearer {create_token(role='admin')['token']}"}
    guest = {"Authorization": f"Bearer {create_token(role='guest')['token']}"}
    ok = client.post("/api/sql/run", json={"sql": "SELECT * FROM dataflow.gold.sales"}, headers=admin)
    assert ok.status_code == 200 and ok.json()["row_count"] == 1000
    bad = client.post("/api/sql/run", json={"sql": "DROP TABLE dataflow.gold.sales"}, headers=admin)
    assert bad.status_code == 400 and "read-only" in bad.json()["detail"]
    assert client.get("/api/sql/catalogs", headers=guest).status_code == 403  # guests can't browse every catalog
    assert client.post("/api/sql/run", json={"sql": "SELECT 1"}).status_code == 401
    split = client.post("/api/sql/split", json={"sql": "SELECT 1; SELECT 2"}, headers=admin)
    assert split.json() == {"statements": [{"sql": "SELECT 1", "line": 1}, {"sql": "SELECT 2", "line": 1}]}
    assert client.post("/api/sql/split", json={"sql": "SELECT 1"}, headers=guest).status_code == 403
    assert client.post("/api/sql/format", json={"sql": "select 1"}, headers=admin).json() == {"sql": "SELECT\n  1"}
