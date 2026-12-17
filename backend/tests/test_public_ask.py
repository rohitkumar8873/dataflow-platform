""""Ask the data" on the showcase website: its own token, shared Gold tables only, limits, charts and CORS."""
import json

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from app.services import ai_service, dashboard_service, databricks_service, github_service, project_info_service, showcase_site
from app.services import public_ask_service as svc
from tests.test_showcase import FACTS  # noqa: F401 - the same fake site data
from app.services import showcase_service as sc

GOLD = [{"name": "sales_by_region", "columns": [{"name": "region", "type": "string", "numeric": False},
                                                 {"name": "revenue", "type": "double", "numeric": True}]},
        {"name": "customer_list", "columns": [{"name": "email", "type": "string", "numeric": False}]}]


@pytest.fixture
def world(monkeypatch):
    rows, secrets, asked = {}, {}, []
    monkeypatch.setattr(project_info_service, "get_raw", lambda key: rows.get(key))
    monkeypatch.setattr(project_info_service, "put_raw", lambda key, value, ensured=False: rows.__setitem__(key, value))
    monkeypatch.setattr(github_service, "_put", lambda n, v: secrets.__setitem__(n, v))
    monkeypatch.setattr(github_service, "_get", lambda n: secrets.get(n))
    monkeypatch.setattr(github_service, "_delete", lambda n: secrets.pop(n, None))
    monkeypatch.setattr(dashboard_service, "gold_tables", lambda: GOLD)

    def ask_gold(question, tables, max_rows):
        asked.append((question, tables, max_rows))
        return {"sql": "SELECT region, SUM(revenue) AS revenue FROM x GROUP BY region LIMIT 100",
                "columns": ["region", "revenue"], "rows": [{"region": "NORTH", "revenue": 10.5}, {"region": "WEST", "revenue": 7}]}
    monkeypatch.setattr(ai_service, "ask_gold", ask_gold)
    svc._config_cache.clear()
    svc._visitors.clear()
    svc._daily.clear()
    return rows, secrets, asked


def test_enable_keeps_only_a_hash_and_checks_tables(world):
    rows, secrets, _ = world
    out = svc.enable(["Sales_By_Region"], 50)
    assert out["enabled"] and out["tables"] == ["sales_by_region"] and "token" not in json.dumps(out)
    stored = json.loads(rows["showcase_ask"])
    assert stored["token_hash"] == svc._hash(secrets["ask_token"]) and secrets["ask_token"] not in rows["showcase_ask"]
    with pytest.raises(ValueError, match="Not a built Gold table"):
        svc.enable(["silver_orders"], 50)
    with pytest.raises(ValueError, match="daily limit"):
        svc.enable(["sales_by_region"], 5000)
    with pytest.raises(ValueError, match="at least one"):
        svc.enable([" "], 50)


def test_a_question_is_answered_with_a_chart(world):
    _, secrets, asked = world
    svc.enable(["sales_by_region"], 50)
    out = svc.ask(secrets["ask_token"], "  top   regions ", "1.2.3.4")
    assert out["question"] == "top regions" and out["chart"] == {"type": "bar", "label": "region", "value": "revenue"}
    assert asked == [("top regions", ["sales_by_region"], svc.MAX_ROWS)]


def test_wrong_token_revoked_or_off(world):
    _, secrets, _ = world
    svc.enable(["sales_by_region"], 50)
    token = secrets["ask_token"]
    with pytest.raises(svc.AskNotFound):
        svc.ask("guess", "top regions", "v")
    svc.rotate()
    svc._config_cache.clear()
    with pytest.raises(svc.AskNotFound):
        svc.ask(token, "top regions", "v")  # the old token stops working
    svc.disable()
    assert "ask_token" not in secrets and svc.site_config() is None
    with pytest.raises(svc.AskNotFound):
        svc.ask(secrets.get("ask_token", ""), "top regions", "v")


def test_limits_per_visitor_and_per_day(world):
    _, secrets, asked = world
    svc.enable(["sales_by_region"], 10)
    token = secrets["ask_token"]
    for i in range(svc.PER_VISITOR_PER_MINUTE):
        svc.ask(token, "top regions", "a", now=1000 + i)
    with pytest.raises(svc.AskLimited, match="in a minute"):
        svc.ask(token, "top regions", "a", now=1010)
    svc.ask(token, "top regions", "a", now=1100)  # a minute later it works again
    for i in range(10 - svc.PER_VISITOR_PER_MINUTE - 1):
        svc.ask(token, "top regions", f"v{i}", now=1200)
    with pytest.raises(svc.AskLimited, match="This site has reached"):
        svc.ask(token, "top regions", "new", now=1300)
    assert len(asked) == 10
    with pytest.raises(ValueError, match="3 to 300"):
        svc.ask(token, "x" * 301, "z", now=1400)


@pytest.mark.parametrize("columns,rows,chart", [
    (["n"], [{"n": 42}], {"type": "kpi", "value": "n"}),
    (["day", "v"], [{"day": "2026-12-01", "v": 1}, {"day": "2026-12-02", "v": 2}], {"type": "line", "label": "day", "value": "v"}),
    (["city", "v"], [{"city": "A", "v": 1}], {"type": "bar", "label": "city", "value": "v"}),
    (["city", "v"], [{"city": str(i), "v": i} for i in range(40)], {"type": "table"}),
    (["email"], [{"email": "a@b"}], {"type": "table"}),
    (["a"], [], {"type": "table"}),
])
def test_chart_choice(columns, rows, chart):
    assert svc.chart_for(columns, rows) == chart


def test_public_route_is_open_to_any_site_but_needs_the_token(world):
    _, secrets, _ = world
    svc.enable(["sales_by_region"], 50)
    client = TestClient(app)
    url = f"/api/public/ask/{get_settings().databricks_catalog}"
    origin = {"Origin": "https://retail-showcase.vercel.app", "Content-Type": "text/plain"}
    ok = client.post(url, content=json.dumps({"token": secrets["ask_token"], "question": "top regions"}), headers=origin)
    assert ok.status_code == 200 and ok.headers["access-control-allow-origin"] == "*"
    assert ok.json()["rows"][0] == {"region": "NORTH", "revenue": 10.5}
    bad = client.post(url, content=json.dumps({"token": "nope", "question": "top regions"}), headers=origin)
    assert bad.status_code == 404 and bad.headers["access-control-allow-origin"] == "*"
    assert client.post(url, content="not json", headers=origin).status_code == 400
    assert client.post("/api/public/ask/bad;name", content="{}", headers=origin).status_code == 404
    assert client.options(url, headers=origin).status_code == 204


def test_ask_gold_shows_and_reads_only_the_shared_tables(monkeypatch):
    s = get_settings()
    shared, other = f"{s.databricks_catalog}.{s.databricks_gold_schema}.sales_by_region", f"{s.databricks_catalog}.{s.databricks_gold_schema}.customer_list"
    monkeypatch.setattr(ai_service, "schema_context", lambda: f"{shared}(region string, revenue double)\n{other}(email string)")
    seen = {}

    def generate(question, table=None, context=None):
        seen["context"] = context
        return seen["sql"]
    monkeypatch.setattr(ai_service, "generate_sql", generate)
    monkeypatch.setattr(databricks_service, "run_query_with_timeout", lambda sql, t, n: {"columns": [], "rows": [], "row_count": 0})
    seen["sql"] = f"SELECT region, SUM(revenue) AS r FROM {shared} GROUP BY region"
    out = ai_service.ask_gold("q", ["sales_by_region"], 100)
    assert other not in seen["context"] and "LIMIT 100" in out["sql"]
    seen["sql"] = f"SELECT email FROM {other}"
    with pytest.raises(ValueError, match="isn't shared"):
        ai_service.ask_gold("q", ["sales_by_region"], 100)
    seen["sql"] = f"DELETE FROM {shared}"
    with pytest.raises(ValueError):
        ai_service.ask_gold("q", ["sales_by_region"], 100)


def test_site_shows_the_box_only_when_on(world, monkeypatch):
    rows, secrets, _ = world
    monkeypatch.setattr(sc, "facts", lambda: FACTS)
    monkeypatch.setattr(project_info_service, "get_info", lambda: {"catalog": "rohit_demo", "name": "Retail", "tagline": "", "named": True})
    page, _ = showcase_site.build(inline=True, api_url="https://api.example.com")
    assert 'id="ask-config"' not in page
    svc.enable(["sales_by_region"], 50)
    page, _ = showcase_site.build(inline=True, api_url="https://api.example.com/")
    config = json.loads(page.split('<script id="ask-config" type="application/json">')[1].split("</script>")[0])
    assert config["api"] == "https://api.example.com" and config["token"] == secrets["ask_token"]
    assert "Top 5 region by revenue in sales_by_region" in page and "customer_list" not in page
    page, _ = showcase_site.build(inline=True)  # no API address: no box
    assert 'id="ask-config"' not in page
