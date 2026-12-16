"""Read-only dashboard links: made, listed, revoked and opened, with a fake warehouse."""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core import auth
from app.main import app
from app.services import share_service as sh

client = TestClient(app)
DASH = {"dashboard_name": "sales", "charts": [
    {"title": "By city", "type": "bar", "table": "sales_by_city", "dimension": "city", "metric": "amount", "agg": "sum"},
    {"title": "Total", "type": "kpi", "table": "sales_by_city", "metric": "amount", "agg": "sum"},
]}


class FakeWarehouse:
    """Keeps share rows in memory and answers the few statements share_service runs."""

    def __init__(self):
        self.rows, self.queries = [], 0

    def execute(self, sql, params=None):
        if sql.lstrip().startswith("INSERT"):
            self.rows.append(dict(params))
        elif sql.lstrip().startswith("DELETE"):
            self.rows = [r for r in self.rows if not (
                r["dashboard_name"] == params["name"] and params.get("share_id", r["share_id"]) == r["share_id"])]

    def query(self, sql, params=None):
        self.queries += 1
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        live = [r for r in self.rows if r["expires_at"] > now]
        if "token_hash = :token_hash" in sql:
            return [r for r in live if r["token_hash"] == params["token_hash"]]
        return [r for r in live if r["dashboard_name"] == params["name"]]


@pytest.fixture
def wh(monkeypatch):
    fake = FakeWarehouse()
    sh._cache.clear()
    monkeypatch.setattr(sh.databricks_service, "execute_statement", fake.execute)
    monkeypatch.setattr(sh.databricks_service, "query_rows", fake.query)
    monkeypatch.setattr(sh.dashboard_service, "get_dashboard", lambda name: DASH if name == "sales" else (_ for _ in ()).throw(ValueError("no")))
    def chart_data(spec):
        if spec.type == "kpi":
            raise RuntimeError("warehouse detail that must not leak")
        return {"sql": "SELECT secret", "rows": [{"label": "Delhi", "value": 5}]}
    monkeypatch.setattr(sh.dashboard_service, "chart_data", chart_data)
    return fake


def test_link_is_made_and_only_its_hash_is_stored(wh):
    made = sh.create_share("sales", 7)
    assert len(made["token"]) >= 30 and made["catalog"]
    stored = wh.rows[0]
    assert made["token"] not in stored.values() and stored["token_hash"] == sh._hash(made["token"])
    assert stored["share_id"] == made["share_id"] and len(made["share_id"]) == 12
    listed = sh.list_shares("sales")
    assert [s["share_id"] for s in listed] == [made["share_id"]] and "token" not in listed[0]


def test_bad_requests_are_refused(wh, monkeypatch):
    with pytest.raises(ValueError, match="1, 7, 30"):
        sh.create_share("sales", 365)
    with pytest.raises(ValueError):
        sh.create_share("missing", 7)
    with pytest.raises(ValueError, match="Unknown link"):
        sh.revoke_share("sales", "x' OR 1=1 --")
    monkeypatch.setattr(sh, "current_workspace", lambda: object())
    with pytest.raises(ValueError, match="connected"):
        sh.create_share("sales", 7)


def test_public_view_has_data_but_no_sql_and_hides_errors(wh):
    token = sh.create_share("sales", 1)["token"]
    page = sh.public_dashboard(token)
    assert page["dashboard_name"] == "sales" and page["charts"][0]["rows"] == [{"label": "Delhi", "value": 5}]
    assert "sql" not in page["charts"][0]
    assert page["charts"][1]["error"] == "This chart could not be loaded." and "warehouse" not in str(page)


def test_answers_are_cached_and_revoke_works_at_once(wh):
    made = sh.create_share("sales", 7)
    sh.public_dashboard(made["token"], now=100)
    sh.public_dashboard(made["token"], now=120)
    assert wh.queries == 1  # second open came from the cache
    sh.revoke_share("sales", made["share_id"])
    with pytest.raises(sh.ShareNotFound):
        sh.public_dashboard(made["token"], now=130)


def test_expired_and_unknown_links_say_the_same(wh):
    made = sh.create_share("sales", 1, now=datetime.now(timezone.utc) - timedelta(days=2))
    for token in (made["token"], "x" * 32, "short"):
        with pytest.raises(sh.ShareNotFound, match="does not exist, has expired or was revoked"):
            sh.public_dashboard(token)


def test_public_route_needs_no_login_but_making_links_does(wh, monkeypatch):
    settings = SimpleNamespace(allow_guest=False, guest_token_hours=2, allow_connect=False, connect_token_hours=8,
                               app_password="pw", auth_secret="s" * 40, auth_token_hours=12)
    monkeypatch.setattr(auth, "get_settings", lambda: settings)
    token = sh.create_share("sales", 7)["token"]
    assert client.post("/api/dashboards/sales/shares", json={"days": 7}).status_code == 401
    ok = client.get(f"/api/public/dashboards/dataflow/{token}")
    assert ok.status_code == 200 and ok.json()["charts"][0]["title"] == "By city"
    assert client.get("/api/public/dashboards/dataflow/" + "y" * 32).status_code == 404
    assert client.get(f"/api/public/dashboards/bad-catalog!/{token}").status_code == 404
