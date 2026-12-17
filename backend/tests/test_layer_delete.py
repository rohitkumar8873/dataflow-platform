"""Deleting Silver rules or a Gold table: checked first, blocked by what is built on top, name typed to confirm."""
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import (
    cross_catalog_service, dashboard_service, databricks_service, gold_service, silver_service, source_service,
)
from app.services import layer_delete_service as svc


@pytest.fixture
def world(monkeypatch):
    state = {"silver": ["geo", "orders"], "gold": [], "dashboards": [], "busy": False, "sql": []}
    monkeypatch.setattr(silver_service, "list_configs", lambda: [{"source_name": s} for s in state["silver"]])
    monkeypatch.setattr(gold_service, "list_configs", lambda: state["gold"])

    def get_config(name):
        match = [g for g in state["gold"] if g["gold_name"] == name]
        if not match:
            raise ValueError(f"No Gold table named '{name}' has been saved yet.")
        return match[0]
    monkeypatch.setattr(gold_service, "get_config", get_config)
    monkeypatch.setattr(dashboard_service, "list_dashboards", lambda: state["dashboards"])
    monkeypatch.setattr(source_service, "_pipeline_busy", lambda: state["busy"])
    monkeypatch.setattr(cross_catalog_service, "readers_of", lambda source: state.get("readers", {}).get(source, []))
    monkeypatch.setattr(databricks_service, "execute_statement", lambda sql, params=None: state["sql"].append((sql, params)))
    return state


def test_silver_delete_removes_only_the_config_row(world):
    out = svc.delete_silver("GEO", "geo")
    assert out["deleted"] and out["silver_table"].endswith(".geo") and "next time the pipeline runs" in out["note"]
    (sql, params), = world["sql"]
    assert sql.startswith("DELETE FROM") and "silver_configs" in sql and params == {"name": "geo"}


def test_silver_delete_needs_the_typed_name(world):
    with pytest.raises(ValueError, match="Type 'geo' to confirm"):
        svc.delete_silver("geo", "ge")
    assert world["sql"] == []


def test_silver_blocked_by_gold_and_by_a_running_pipeline(world):
    world["gold"] = [{"gold_name": "orders_by_city", "config": {"base": "orders"}},
                     {"gold_name": "sales_mix", "config": {"base": "sales", "join": {"source": "orders"}}}]
    world["busy"] = True
    check = svc.silver_delete_check("orders")
    assert len(check["blockers"]) == 3 and "orders_by_city" in check["blockers"][0] and "sales_mix" in check["blockers"][1]
    with pytest.raises(ValueError, match="Delete it on the Gold page first"):
        svc.delete_silver("orders", "orders")
    assert world["sql"] == []


def test_silver_unknown_or_bad_name(world):
    with pytest.raises(ValueError, match="no saved Silver rules"):
        svc.silver_delete_check("ghost")
    with pytest.raises(ValueError):
        svc.silver_delete_check("bad name;")


def test_gold_delete_and_dashboard_blocker(world):
    world["gold"] = [{"gold_name": "orders_by_city", "config": {"base": "orders"}}]
    world["dashboards"] = [{"dashboard_name": "sales", "charts": [{"table": "orders_by_city"}]},
                           {"dashboard_name": "other", "charts": [{"table": "x"}]}]
    check = svc.gold_delete_check("orders_by_city")
    assert check["blockers"] == ["Dashboard 'sales' has a chart on it. Remove the chart or the dashboard first."]
    world["dashboards"] = world["dashboards"][1:]
    out = svc.delete_gold("orders_by_city", " Orders_By_City ")
    assert out["deleted"] and "gold_configs" in world["sql"][0][0]
    with pytest.raises(ValueError, match="No Gold table"):
        svc.gold_delete_check("ghost")


def test_routes(world):
    client = TestClient(app)
    assert client.get("/api/silver/sources/geo/delete-check").json()["blockers"] == []
    assert client.post("/api/silver/sources/geo/delete", json={"confirm": "nope"}).status_code == 400
    assert client.post("/api/silver/sources/geo/delete", json={"confirm": "geo"}).status_code == 200
    assert client.get("/api/gold/tables/ghost/delete-check").status_code == 400


def test_silver_blocked_by_a_gold_table_in_another_catalog(world):
    world["readers"] = {"geo": ["b.quakes_by_day"]}
    check = svc.silver_delete_check("geo")
    assert check["blockers"] == ["Gold table 'b.quakes_by_day' in another catalog reads it. "
                                 "Delete it there first (switch catalog at the top)."]
