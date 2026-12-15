"""Set up my workspace: order, idempotent SQL, stop at the first failure, routes exist."""
import pytest

from app.core.config import get_settings
from app.main import app
from app.services import setup_service


@pytest.fixture
def calls(monkeypatch):
    ran = []
    monkeypatch.setattr(setup_service.dbx, "run_statements", lambda statements: ran.append(statements))
    monkeypatch.setattr(setup_service.pipeline_service, "deploy_bronze_pipeline", lambda: {"action": "created"})
    return ran


def test_plan_is_ordered_idempotent_and_from_settings():
    steps = setup_service.plan()
    assert [s["step"] for s in steps] == ["catalog", "schemas", "volume", "tables"]
    statements = [sql for s in steps for sql in s["statements"]]
    assert all("IF NOT EXISTS" in sql for sql in statements)
    assert all(get_settings().databricks_catalog in sql for sql in statements)
    assert len(steps[1]["statements"]) == len(get_settings().databricks_schemas)
    assert len(steps[3]["statements"]) == 5


def test_run_setup_runs_every_step_then_deploys(calls):
    result = setup_service.run_setup()
    assert result["ok"] is True
    assert [s["step"] for s in result["steps"]] == ["catalog", "schemas", "volume", "tables", "pipeline"]
    assert all(s["status"] == "done" for s in result["steps"])
    assert len(calls) == 4


def test_run_setup_stops_at_first_failure(calls, monkeypatch):
    def fail_on_schemas(statements):
        if "CREATE SCHEMA" in statements[0]:
            raise RuntimeError("PERMISSION_DENIED: User does not have CREATE SCHEMA\nlong trace...")
        calls.append(statements)
    monkeypatch.setattr(setup_service.dbx, "run_statements", fail_on_schemas)
    result = setup_service.run_setup()
    assert result["ok"] is False
    assert [s["status"] for s in result["steps"]] == ["done", "failed"]
    assert result["steps"][1]["error"] == "PERMISSION_DENIED: User does not have CREATE SCHEMA"  # first line only
    assert len(calls) == 1  # nothing after the failure ran


def test_pipeline_failure_is_reported(calls, monkeypatch):
    def fail():
        raise RuntimeError("Upload failed")
    monkeypatch.setattr(setup_service.pipeline_service, "deploy_bronze_pipeline", fail)
    result = setup_service.run_setup()
    assert result["ok"] is False and result["steps"][-1] == {
        "step": "pipeline", "label": setup_service.LABELS["pipeline"], "status": "failed", "error": "Upload failed"}


def test_only_tables_for_the_script(calls):
    result = setup_service.run_setup(steps={"tables"}, deploy=False)
    assert [s["step"] for s in result["steps"]] == ["tables"] and len(calls) == 1


def test_routes_exist():
    paths = app.openapi()["paths"]
    assert "get" in paths["/api/setup/status"] and "post" in paths["/api/setup/workspace"]


def test_catalog_route_exists():
    assert "get" in app.openapi()["paths"]["/api/setup/catalog"]
