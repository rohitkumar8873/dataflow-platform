"""Live dashboards on the showcase site: own token, picked dashboards only, cache per pipeline run, CORS, page."""
import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from app.services import (
    dashboard_service, github_service, live_dashboard_service as svc, project_info_service, showcase_service as sc,
    showcase_site,
)
from tests.test_showcase import FACTS

BOARDS = {
    "sales": {"dashboard_name": "sales", "updated_at": None, "charts": [
        {"title": "Revenue by city", "type": "bar", "table": "sales_by_city", "dimension": "city", "metric": "revenue",
         "agg": "sum", "sort": "dimension", "limit": 20},
        {"title": "Total revenue", "type": "kpi", "table": "sales_by_city", "metric": "revenue", "agg": "sum",
         "sort": "dimension", "limit": 20}]},
    "weather": {"dashboard_name": "weather", "updated_at": None, "charts": [
        {"title": "Temperature", "type": "line", "table": "weather_hourly", "dimension": "hour", "metric": "temp_c",
         "agg": "avg", "sort": "dimension", "limit": 48}]},
}


class Clock:
    """The fake world: the newest finished pipeline run, and how many chart queries ran."""
    def __init__(self):
        self.run = {"run_id": "run-1", "started_at": "2026-12-17T05:00:00+00:00", "trigger": "JOB_TASK"}
        self.run_checks = 0
        self.queries = 0
        self.value = 100


@pytest.fixture
def world(monkeypatch):
    rows, secrets, clock = {}, {}, Clock()
    monkeypatch.setattr(project_info_service, "get_raw", lambda key: rows.get(key))
    monkeypatch.setattr(project_info_service, "put_raw", lambda key, value, ensured=False: rows.__setitem__(key, value))
    monkeypatch.setattr(github_service, "_put", lambda n, v: secrets.__setitem__(n, v))
    monkeypatch.setattr(github_service, "_get", lambda n: secrets.get(n))
    monkeypatch.setattr(github_service, "_delete", lambda n: secrets.pop(n, None))
    monkeypatch.setattr(dashboard_service, "list_dashboards", lambda: list(BOARDS.values()))

    def get_dashboard(name):
        if name not in BOARDS:
            raise ValueError(f"No dashboard named '{name}'.")
        return BOARDS[name]

    def chart_data(spec):
        clock.queries += 1
        if spec.type == "kpi":
            return {"sql": "x", "rows": [{"value": clock.value}]}
        from decimal import Decimal
        return {"sql": "x", "rows": [{"label": "Delhi", "value": Decimal("10.50")}, {"label": "Pune", "value": 7}]}

    def latest_run():
        clock.run_checks += 1
        return clock.run

    monkeypatch.setattr(dashboard_service, "get_dashboard", get_dashboard)
    monkeypatch.setattr(dashboard_service, "chart_data", chart_data)
    monkeypatch.setattr(svc, "latest_run", latest_run)
    svc._config_cache.clear()
    svc._data_cache.clear()
    return rows, secrets, clock


def test_enable_keeps_only_a_hash_and_checks_the_picks(world):
    rows, secrets, _ = world
    out = svc.enable(["Weather", "sales", "weather"], 15)
    assert out["enabled"] and out["dashboards"] == ["weather", "sales"] and out["refresh_minutes"] == 15
    assert "token" not in json.dumps(out)
    stored = json.loads(rows["showcase_live"])
    assert stored["token_hash"] == svc._hash(secrets["live_token"]) and secrets["live_token"] not in rows["showcase_live"]
    with pytest.raises(ValueError, match="No saved dashboard"):
        svc.enable(["nope"], 15)
    with pytest.raises(ValueError, match="every"):
        svc.enable(["sales"], 7)
    with pytest.raises(ValueError, match="at least one"):
        svc.enable([" "], 15)


def test_data_is_reused_until_a_new_run_finishes(world):
    _, secrets, clock = world
    svc.enable(["sales"], 15)
    token = secrets["live_token"]
    clock.run_checks = 0  # the settings answer looked once
    first = svc.public_data(token, now=1000)
    chart = first["dashboards"][0]["charts"][0]
    assert chart["rows"] == [{"label": "Delhi", "value": 10.5}, {"label": "Pune", "value": 7}]  # Decimal made plain
    assert "table" not in chart and first["run"]["run_id"] == "run-1" and first["refresh_seconds"] == 900
    assert first["dashboards"][0]["charts"][1]["rows"] == [{"value": 100}]
    assert clock.queries == 2 and clock.run_checks == 1

    assert svc.public_data(token, now=1030) is first  # within the minute: not even a run check
    assert clock.run_checks == 1
    assert svc.public_data(token, now=1100) is first  # run check, same run: no queries
    assert clock.run_checks == 2 and clock.queries == 2

    clock.run = {**clock.run, "run_id": "run-2"}  # the scheduled run finished
    clock.value = 250
    fresh = svc.public_data(token, now=1200)
    assert fresh is not first and fresh["run"]["run_id"] == "run-2"
    assert fresh["dashboards"][0]["charts"][1]["rows"] == [{"value": 250}] and clock.queries == 4


def test_no_run_to_go_by_falls_back_to_time(world):
    _, secrets, clock = world
    svc.enable(["sales"], 15)
    clock.run = None
    first = svc.public_data(secrets["live_token"], now=0)
    assert svc.public_data(secrets["live_token"], now=svc.FALLBACK_SECONDS - 1) is first
    assert svc.public_data(secrets["live_token"], now=svc.FALLBACK_SECONDS + svc.CHECK_SECONDS) is not first


def test_changing_the_picks_shows_at_once_and_deleted_boards_are_skipped(world):
    _, secrets, _ = world
    svc.enable(["sales"], 15)
    assert [d["name"] for d in svc.public_data(secrets["live_token"], now=0)["dashboards"]] == ["sales"]
    svc.enable(["weather", "sales"], 5)
    out = svc.public_data(secrets["live_token"], now=1)
    assert [d["name"] for d in out["dashboards"]] == ["weather", "sales"] and out["refresh_seconds"] == 300
    BOARDS["gone"] = {"dashboard_name": "gone", "charts": []}
    try:
        svc.enable(["gone", "sales"], 5)
    finally:
        del BOARDS["gone"]
    assert [d["name"] for d in svc.public_data(secrets["live_token"], now=2)["dashboards"]] == ["sales"]


def test_wrong_token_replaced_or_off(world):
    _, secrets, _ = world
    svc.enable(["sales"], 15)
    token = secrets["live_token"]
    with pytest.raises(svc.LiveNotFound):
        svc.public_data("guess-guess-guess-guess", now=0)
    svc.rotate()
    with pytest.raises(svc.LiveNotFound):
        svc.public_data(token, now=0)  # the old token stops working at once
    svc.disable()
    assert "live_token" not in secrets and svc.site_config() is None
    with pytest.raises(ValueError, match="first"):
        svc.rotate()


def test_latest_run_skips_failed_and_validate_only_runs(monkeypatch):
    from app.services import pipeline_service, live_dashboard_service

    def update(uid, state, validate=False):
        return SimpleNamespace(update_id=uid, state=SimpleNamespace(value=state), validate_only=validate,
                               creation_time=1765947600000, cause=SimpleNamespace(value="JOB_TASK"))
    updates = [update("a", "RUNNING"), update("b", "FAILED"), update("c", "COMPLETED", True), update("d", "COMPLETED")]
    client = SimpleNamespace(pipelines=SimpleNamespace(list_updates=lambda **kw: SimpleNamespace(updates=updates)))
    monkeypatch.setattr(pipeline_service, "existing_pipeline_id", lambda: "p1")
    monkeypatch.setattr(live_dashboard_service, "get_workspace_client", lambda: client)
    run = live_dashboard_service.latest_run()
    assert run["run_id"] == "d" and run["trigger"] == "JOB_TASK" and run["started_at"].startswith("2025-12-17T05:00")
    monkeypatch.setattr(pipeline_service, "existing_pipeline_id", lambda: None)
    assert live_dashboard_service.latest_run() is None


def test_public_route_is_open_to_any_site_but_needs_the_token(world):
    _, secrets, _ = world
    svc.enable(["sales"], 15)
    client = TestClient(app)
    url = f"/api/public/live/{get_settings().databricks_catalog}"
    origin = {"Origin": "https://retail-showcase.vercel.app", "Content-Type": "text/plain"}
    ok = client.post(url, content=json.dumps({"token": secrets["live_token"]}), headers=origin)
    assert ok.status_code == 200 and ok.headers["access-control-allow-origin"] == "*"
    assert ok.json()["dashboards"][0]["charts"][0]["rows"][0] == {"label": "Delhi", "value": 10.5}
    bad = client.post(url, content=json.dumps({"token": "nope"}), headers=origin)
    assert bad.status_code == 404 and bad.headers["access-control-allow-origin"] == "*"
    assert client.post(url, content="not json", headers=origin).status_code == 400
    assert client.post("/api/public/live/bad;name", content="{}", headers=origin).status_code == 404
    assert client.options(url, headers=origin).status_code == 204


def test_settings_routes_never_return_the_token(world, monkeypatch):  # settings() reads Databricks, so it is faked
    _, secrets, _ = world
    monkeypatch.setattr(svc, "settings", lambda: {"enabled": bool(secrets), "dashboards": ["sales"]})
    client = TestClient(app)
    on = client.put("/api/showcase/live", json={"dashboards": ["sales"], "refresh_minutes": 5})
    assert on.status_code == 200, on.text
    assert on.json()["enabled"] and secrets["live_token"] not in on.text
    assert secrets["live_token"] not in client.get("/api/showcase/live").text
    assert client.post("/api/showcase/live/rotate").status_code == 200
    assert client.delete("/api/showcase/live").json()["enabled"] is False


def test_site_shows_live_dashboards_only_when_on(world, monkeypatch):
    _, secrets, _ = world
    monkeypatch.setattr(sc, "facts", lambda: FACTS)
    monkeypatch.setattr(project_info_service, "get_info", lambda: {"catalog": "rohit_demo", "name": "Retail", "tagline": "", "named": True})
    page, _ = showcase_site.build(inline=True, api_url="https://api.example.com")
    assert 'id="live-config"' not in page and 'id="live"' not in page
    svc.enable(["sales"], 30)
    page, _ = showcase_site.build(inline=True, api_url="https://api.example.com/")
    config = json.loads(page.split('<script id="live-config" type="application/json">')[1].split("</script>")[0])
    assert config == {"api": "https://api.example.com", "catalog": get_settings().databricks_catalog,
                      "token": secrets["live_token"], "refresh_seconds": 1800}
    assert 'id="live"' in page and "Live dashboards" in page and "innerHTML" not in page.split('id="live-config"')[1]
    page, _ = showcase_site.build(inline=True)  # no API address: no live charts
    assert 'id="live-config"' not in page
