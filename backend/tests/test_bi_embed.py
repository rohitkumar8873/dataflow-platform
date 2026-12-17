"""Databricks AI/BI dashboards: the list, the service principal secret, the token exchange, the public route and the site."""
import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import bi_embed_service as svc
from app.services import databricks_service, github_service, gold_service, project_info_service, project_service
from app.services import showcase_service as sc, showcase_site
from tests.test_showcase import FACTS

DASH = "01ef0123456789abcdef0123456789ab"
OTHER = "01efaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
HOST = "https://dbc-1234.cloud.databricks.com"
CLIENT = "1b2c3d4e-5f60-7182-93a4-b5c6d7e8f901"


class FakeResponse:
    def __init__(self, status, body):
        self.status_code, self._body = status, body

    def json(self):
        return self._body


@pytest.fixture
def world(monkeypatch):
    rows, secrets, calls = {}, {}, []
    monkeypatch.setattr(project_info_service, "get_raw", lambda key: rows.get(key))
    monkeypatch.setattr(project_info_service, "put_raw", lambda key, value, ensured=False: rows.__setitem__(key, value))
    monkeypatch.setattr(github_service, "_put", lambda n, v: secrets.__setitem__(n, v))
    monkeypatch.setattr(github_service, "_get", lambda n: secrets.get(n))
    monkeypatch.setattr(github_service, "_delete", lambda n: secrets.pop(n, None))
    monkeypatch.setattr(gold_service, "list_configs", lambda: [{"gold_name": "sales_by_region"}])
    monkeypatch.setattr(databricks_service, "current_host", lambda: HOST + "/")

    published = {DASH: "Sales overview", OTHER: "Other"}

    def get_published(dashboard_id):
        if dashboard_id not in published:
            raise LookupError("not published")

    lakeview = SimpleNamespace(
        get_published=get_published,
        get=lambda dashboard_id: SimpleNamespace(display_name=published[dashboard_id]),
        list=lambda: [SimpleNamespace(dashboard_id=DASH, display_name="Sales overview"),
                      SimpleNamespace(dashboard_id="not-an-id", display_name="Legacy")])
    client = SimpleNamespace(lakeview=lakeview, get_workspace_id=lambda: 7474650000000000)
    monkeypatch.setattr(databricks_service, "get_workspace_client", lambda: client)

    def post(url, params=None, data=None, auth=None, timeout=None):
        calls.append(("POST", url, params, dict(data), auth))
        if auth[1] == "wrong-secret-123":
            return FakeResponse(401, {})
        if data.get("scope") == "dashboards":
            return FakeResponse(200, {"access_token": "sp-token"})
        return FakeResponse(200, {"access_token": f"viewer-token-{len(calls)}"})

    def get(url, params=None, headers=None, timeout=None):
        calls.append(("GET", url, params, headers, None))
        return FakeResponse(200, {"authorization_details": [{"type": "workspace_permission"}],
                                  "custom_claim": "urn:aibi:external_data:x"})

    monkeypatch.setattr(svc.requests, "post", post)
    monkeypatch.setattr(svc.requests, "get", get)
    svc._tokens.clear()
    svc._visitors.clear()
    svc._workspace_ids.clear()
    return rows, secrets, calls


def test_a_link_or_an_id_is_accepted():
    assert svc.parse_ref(DASH.upper()) == (DASH, "")
    assert svc.parse_ref(f"{HOST}/dashboardsv3/{DASH}/published/pages/9f1c2b3a?o=123") == (DASH, "9f1c2b3a")
    assert svc.parse_ref(f"{HOST}/dashboardsv3/{DASH}") == (DASH, "")
    with pytest.raises(ValueError, match="32-character ID"):
        svc.parse_ref("https://evil.example.com/x")


def test_add_checks_publish_title_tables_and_duplicates(world):
    rows, _, _ = world
    out = svc.add(f"{HOST}/dashboardsv3/{DASH}/published", gold_tables=["Sales_By_Region"])
    entry = out["dashboards"][0]
    assert entry["title"] == "Sales overview" and entry["gold_tables"] == ["sales_by_region"] and entry["on_site"]
    assert entry["link"] == f"{HOST}/dashboardsv3/{DASH}/published" and not out["connected"]
    assert json.loads(rows["bi_dashboards"])["dashboards"][0]["id"] == DASH
    with pytest.raises(ValueError, match="already on the list"):
        svc.add(DASH)
    with pytest.raises(ValueError, match="no published dashboard"):
        svc.add("01ef9999999999999999999999999999")
    with pytest.raises(ValueError, match="Not a saved Gold table"):
        svc.add(OTHER, gold_tables=["silver_orders"])


def test_update_and_remove(world):
    svc.add(DASH)
    out = svc.update(DASH, {"title": "  Revenue   by region ", "on_site": False, "page_id": "p1"})
    assert out["dashboards"][0]["title"] == "Revenue by region" and not out["dashboards"][0]["on_site"]
    with pytest.raises(ValueError, match="Page ID"):
        svc.update(DASH, {"page_id": "bad page"})
    with pytest.raises(ValueError, match="isn't on the list"):
        svc.update(OTHER, {"title": "x"})
    assert svc.remove(DASH)["dashboards"] == []


def test_available_skips_legacy_ids(world):
    assert svc.available() == [{"id": DASH, "title": "Sales overview"}]


def test_connect_keeps_the_secret_only_in_the_scope(world):
    rows, secrets, _ = world
    with pytest.raises(ValueError, match="refused the service principal"):
        svc.connect(CLIENT, "wrong-secret-123")
    assert "bi_sp_secret" not in secrets
    out = svc.connect(CLIENT, "dose-secret-12345")
    assert out["connected"] and out["client_id"] == CLIENT
    assert secrets["bi_sp_secret"] == "dose-secret-12345" and "dose-secret" not in rows["bi_dashboards"]
    assert "dose-secret" not in json.dumps(out)
    with pytest.raises(ValueError, match="Application ID"):
        svc.connect("nope", "dose-secret-12345")
    assert not svc.disconnect()["connected"] and "bi_sp_secret" not in secrets


def test_embed_runs_the_three_step_exchange_and_reuses_the_token(world):
    _, _, calls = world
    svc.add(DASH)
    with pytest.raises(ValueError, match="Connect a service principal"):
        svc.embed(DASH, "dataflow-app")
    svc.connect(CLIENT, "dose-secret-12345")
    calls.clear()
    out = svc.embed(DASH, "dataflow-app", now=1000)
    assert out["token"].startswith("viewer-token") and out["workspace_id"] == "7474650000000000"
    assert out["instance_url"] == HOST and out["dashboard_id"] == DASH
    first, info, last = calls
    assert first[1] == f"{HOST}/oidc/v1/token" and first[2] == {"o": "7474650000000000"}
    assert info[1] == f"{HOST}/api/2.0/lakeview/dashboards/{DASH}/published/tokeninfo"
    assert info[2]["external_viewer_id"] == "dataflow-app" and info[3] == {"Authorization": "Bearer sp-token"}
    assert json.loads(last[3]["authorization_details"]) == [{"type": "workspace_permission"}]
    assert last[3]["custom_claim"] == "urn:aibi:external_data:x" and "scope" not in last[3]
    assert svc.embed(DASH, "dataflow-app", now=1100)["token"] == out["token"] and len(calls) == 3  # reused
    svc.embed(DASH, "dataflow-app", now=1000 + svc.TOKEN_REUSE_SECONDS + 1)
    assert len(calls) == 6  # fresh token before the hour is up
    with pytest.raises(svc.EmbedNotFound):
        svc.embed(OTHER, "dataflow-app")


def test_public_route_only_for_site_dashboards_with_limits(world):
    svc.add(DASH)
    svc.add(OTHER, on_site=False)
    client = TestClient(app)
    url = f"/api/public/bi/rohit_demo/{DASH}"
    off = client.get(url)  # no service principal yet: nothing is on the site
    assert off.status_code == 404 and off.headers["access-control-allow-origin"] == "*"
    svc.connect(CLIENT, "dose-secret-12345")
    ok = client.get(url)
    assert ok.status_code == 200 and ok.json()["token"].startswith("viewer-token")
    assert ok.headers["access-control-allow-origin"] == "*" and ok.headers["cache-control"] == "no-store"
    assert client.get(f"/api/public/bi/rohit_demo/{OTHER}").status_code == 404  # not ticked "on site"
    assert client.get("/api/public/bi/bad-catalog!/x").status_code == 404
    for _ in range(svc.PUBLIC_PER_VISITOR_PER_MINUTE):
        client.get(url)
    limited = client.get(url)
    assert limited.status_code == 429 and "Wait a minute" in limited.json()["detail"]


def test_public_route_hides_databricks_errors(world, monkeypatch):
    svc.add(DASH)
    svc.connect(CLIENT, "dose-secret-12345")
    monkeypatch.setattr(svc, "_viewer_token", lambda d, v: (_ for _ in ()).throw(ValueError("internal detail")))
    response = TestClient(app).get(f"/api/public/bi/rohit_demo/{DASH}")
    assert response.status_code == 503 and "internal detail" not in response.text


def test_in_app_routes(world):
    client = TestClient(app)
    added = client.post("/api/bi", json={"ref": DASH, "title": "Sales", "gold_tables": ["sales_by_region"]})
    assert added.status_code == 201 and added.json()["dashboards"][0]["title"] == "Sales"
    assert client.delete("/api/bi/connect").json()["connected"] is False  # not read as a dashboard ID
    assert client.get("/api/bi").json()["dashboards"][0]["id"] == DASH
    assert client.get(f"/api/bi/{DASH}/embed").status_code == 400  # not connected yet
    assert client.post("/api/bi/connect", json={"client_id": CLIENT, "secret": "dose-secret-12345"}).json()["connected"]
    assert client.get(f"/api/bi/{DASH}/embed").json()["dashboard_id"] == DASH
    assert client.get("/api/bi/available").json()["dashboards"][0]["id"] == DASH


def test_site_shows_live_dashboards_only_when_connected(world, monkeypatch):
    rows, _, _ = world
    monkeypatch.setattr(project_info_service, "get_info",
                        lambda: {"catalog": "rohit_demo", "name": "Retail", "tagline": "", "named": True})
    monkeypatch.setattr(sc, "facts", lambda: FACTS)
    svc.add(DASH, description="Revenue <by> region", gold_tables=["sales_by_region"])
    page, _ = showcase_site.build(inline=True, api_url="https://api.example.com/")
    assert 'id="live-bi"' not in page  # no service principal yet
    svc.connect(CLIENT, "dose-secret-12345")
    page, _ = showcase_site.build(inline=True, api_url="https://api.example.com/")
    assert 'id="live-bi"' in page and f'data-bi="{DASH}"' in page and "Revenue &lt;by&gt; region" in page
    assert '"api": "https://api.example.com"' in page and "@databricks/aibi-client@2.0.0" in page
    assert "dose-secret" not in page and "sp-token" not in page and "viewer-token" not in page
    page, _ = showcase_site.build(inline=True, api_url="")  # no API address: no live box
    assert 'id="live-bi"' not in page


def test_export_lists_the_dashboards(world, monkeypatch):
    monkeypatch.setattr(project_service.bundle_service, "build_files",
                        lambda: {"databricks.yml": 'bundle:\n  name: "dataflow_rohit_demo"\n'})
    monkeypatch.setattr(project_service, "collect", lambda: {"dashboards": []})
    assert "dashboards/README.md" not in project_service.build_files()
    svc.add(DASH, description="Revenue by region", gold_tables=["sales_by_region"])
    sc.set_vercel(project="retail", last_url="https://retail.vercel.app")
    files = project_service.build_files()
    assert "## Sales overview" in files["dashboards/README.md"]
    assert "[showcase site](https://retail.vercel.app)" in files["dashboards/README.md"]
    assert json.loads(files["configs/bi_dashboards.json"])[0]["id"] == DASH
    assert "dashboards/README.md" in files["README.md"]
