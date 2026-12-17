"""Project name per catalog: stored as key/value rows, trimmed, limited, never empty once set."""
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import databricks_service
from app.services import project_info_service as svc


@pytest.fixture
def store(monkeypatch):
    rows = {}

    def execute(sql, params=None):
        if params:
            rows[params["key"]] = params["value"]
    monkeypatch.setattr(databricks_service, "execute_statement", execute)
    monkeypatch.setattr(databricks_service, "query_rows",
                        lambda sql, params=None: [{"key": k, "value": v, "updated_at": None} for k, v in rows.items()])
    return rows


def test_new_catalog_has_no_name(store):
    info = svc.get_info()
    assert info["named"] is False and info["name"] == "" and info["catalog"]


def test_name_is_trimmed_and_kept(store):
    info = svc.update_info({"name": "  Retail   sales  analytics ", "ghost": "x"})
    assert info["name"] == "Retail sales analytics" and info["named"]
    assert "ghost" not in store


def test_empty_or_long_name_is_refused(store):
    with pytest.raises(ValueError, match="Give the project a name"):
        svc.update_info({"name": "   "})
    with pytest.raises(ValueError, match="at most 200"):
        svc.update_info({"tagline": "x" * 201})


def test_routes(store):
    client = TestClient(app)
    assert client.get("/api/project/info").json()["named"] is False
    r = client.put("/api/project/info", json={"name": "Quake watch"})
    assert r.status_code == 200 and r.json()["name"] == "Quake watch"
    assert client.put("/api/project/info", json={"name": " "}).status_code == 400
    assert client.put("/api/project/info", json={"name": "x" * 81}).status_code == 422
