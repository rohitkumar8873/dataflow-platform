"""Deleting one uploaded file, or removing a source from Bronze: checked first, name typed to confirm."""
import types

import pytest
from databricks.sdk.errors import NotFound
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from app.services import databricks_service, silver_service, source_service
from app.services import layer_delete_service as svc

UID = "0b6c1d0e-1111-4222-8333-944455556666"


@pytest.fixture
def world(monkeypatch):
    landing = get_settings().landing_volume_path
    state = {"uploads": {UID: {"upload_id": UID, "source_name": "orders", "original_filename": "Orders_Jan.csv",
                               "stored_path": f"{landing}/orders/2026/12/01/101010_orders_jan.csv", "size_bytes": 2048}},
             "others": 1, "bronze": {"orders": "demo1.bronze.orders"}, "silver": [], "busy": False,
             "sql": [], "deleted": [], "missing": False}

    def query_rows(sql, params=None):
        if "upload_id = :id" in sql:
            row = state["uploads"].get(params["id"])
            return [row] if row else []
        if "COUNT(*)" in sql:
            return [{"n": state["others"]}]
        target = state["bronze"].get(params["name"])
        return [{"target_table": target}] if target else []

    def delete(path):
        if state["missing"]:
            raise NotFound(path)
        state["deleted"].append(path)

    monkeypatch.setattr(databricks_service, "query_rows", query_rows)
    monkeypatch.setattr(databricks_service, "execute_statement", lambda sql, params=None: state["sql"].append((sql, params)))
    monkeypatch.setattr(databricks_service, "get_workspace_client",
                        lambda: types.SimpleNamespace(files=types.SimpleNamespace(delete=delete)))
    monkeypatch.setattr(silver_service, "list_configs", lambda: [{"source_name": s} for s in state["silver"]])
    monkeypatch.setattr(source_service, "_pipeline_busy", lambda: state["busy"])
    return state


def test_upload_check_changes_nothing(world):
    check = svc.upload_delete_check(UID)
    assert check["source_name"] == "orders" and check["other_files"] == 1
    assert check["bronze_table"] == "demo1.bronze.orders" and check["blockers"] == []
    assert world["sql"] == [] and world["deleted"] == []


def test_upload_delete_removes_the_file_and_its_log_row(world):
    out = svc.delete_upload(UID, " orders_jan.CSV ")
    assert world["deleted"] == [world["uploads"][UID]["stored_path"]]
    (sql, params), = world["sql"]
    assert sql.startswith("DELETE FROM") and "file_uploads" in sql and params == {"id": UID}
    assert out["deleted"] and "Full refresh" in out["note"]


def test_upload_delete_needs_the_file_name(world):
    with pytest.raises(ValueError, match="Type 'orders_jan.csv' to confirm"):
        svc.delete_upload(UID, "orders")
    assert world["sql"] == [] and world["deleted"] == []


def test_upload_already_gone_from_the_volume_still_clears_the_row(world):
    world["missing"] = True
    svc.delete_upload(UID, "orders_jan.csv")
    assert len(world["sql"]) == 1


def test_last_file_running_pipeline_and_outside_path_block(world):
    world["others"], world["busy"] = 0, True
    world["uploads"][UID]["stored_path"] = "/Volumes/other/place/x.csv"
    blockers = svc.upload_delete_check(UID)["blockers"]
    assert len(blockers) == 3 and "Data Sources page" in blockers[0] and "outside" in blockers[1]
    with pytest.raises(ValueError, match="only file"):
        svc.delete_upload(UID, "orders_jan.csv")
    assert world["sql"] == [] and world["deleted"] == []


def test_upload_bad_or_unknown_id(world):
    with pytest.raises(ValueError, match="not an upload id"):
        svc.upload_delete_check("x' OR 1=1 --")
    with pytest.raises(ValueError, match="no longer in the upload log"):
        svc.upload_delete_check("0b6c1d0e-1111-4222-8333-000000000000")


def test_bronze_delete_removes_only_the_registration(world):
    out = svc.delete_bronze("Orders", "orders")
    (sql, params), = world["sql"]
    assert sql.startswith("DELETE FROM") and "bronze_sources" in sql and params == {"name": "orders"}
    assert out["bronze_table"] == "demo1.bronze.orders" and "files stay" in out["note"]
    assert world["deleted"] == []


def test_bronze_blocked_by_silver_rules_and_running_pipeline(world):
    world["silver"], world["busy"] = ["orders"], True
    assert len(svc.bronze_delete_check("orders")["blockers"]) == 2
    with pytest.raises(ValueError, match="Silver page first"):
        svc.delete_bronze("orders", "orders")
    assert world["sql"] == []


def test_bronze_unknown_or_bad_name(world):
    with pytest.raises(ValueError, match="not registered in Bronze"):
        svc.bronze_delete_check("ghost")
    with pytest.raises(ValueError):
        svc.bronze_delete_check("bad name;")


def test_routes(world):
    client = TestClient(app)
    assert client.get(f"/api/uploads/{UID}/delete-check").json()["blockers"] == []
    assert client.post(f"/api/uploads/{UID}/delete", json={"confirm": "nope"}).status_code == 400
    assert client.post(f"/api/uploads/{UID}/delete", json={"confirm": "orders_jan.csv"}).status_code == 200
    assert client.get("/api/bronze/sources/orders/delete-check").json()["bronze_table"] == "demo1.bronze.orders"
    assert client.post("/api/bronze/sources/orders/delete", json={"confirm": "orders"}).status_code == 200
    assert client.get("/api/bronze/sources/ghost/delete-check").status_code == 400
