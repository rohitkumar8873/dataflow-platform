"""API contract tests: status codes and error messages, with every Databricks call faked."""
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import ai_service, databricks_service, gold_service, monitoring_service

client = TestClient(app)


def never_called(*args, **kwargs):
    raise AssertionError("This must not be called: the request should have been refused first.")


# ---------- AI assistant ----------

def test_ai_question_too_short_is_422():
    assert client.post("/api/ai/ask", json={"question": "hi"}).status_code == 422


def test_ai_destructive_sql_is_refused_and_never_runs(monkeypatch):
    """Even if the model returns DROP TABLE, the guard stops it before anything reaches Databricks."""
    monkeypatch.setattr(ai_service, "generate_sql", lambda question: "DROP TABLE dataflow.silver.orders")
    monkeypatch.setattr(databricks_service, "run_query_with_timeout", never_called)
    monkeypatch.setattr(ai_service, "run_query_with_timeout", never_called, raising=False)

    response = client.post("/api/ai/ask", json={"question": "please clean up the orders table"})
    assert response.status_code == 400
    assert "SELECT" in response.json()["detail"]  # e.g. "Only SELECT queries are allowed."


def test_ai_safe_sql_runs_with_the_row_limit(monkeypatch):
    seen = {}

    def fake_run(statement, timeout_seconds, max_rows):
        seen["statement"] = statement
        return {"columns": ["city"], "rows": [{"city": "BENGALURU"}], "row_count": 1}

    monkeypatch.setattr(ai_service, "generate_sql", lambda question: "SELECT city FROM dataflow.gold.sales_by_city")
    monkeypatch.setattr(databricks_service, "run_query_with_timeout", fake_run)
    monkeypatch.setattr(ai_service, "run_query_with_timeout", fake_run, raising=False)

    response = client.post("/api/ai/ask", json={"question": "Which cities do we sell in?"})
    assert response.status_code == 200
    assert response.json()["rows"] == [{"city": "BENGALURU"}]
    assert seen["statement"].endswith("LIMIT 200")


# ---------- Gold ----------

def test_gold_preview_returns_compiled_sql(fake_silver, monkeypatch):
    monkeypatch.setattr(gold_service, "_sample", lambda sql: {"row_count": 7, "rows": []})
    body = {"base": "orders", "group_by": ["category"],
            "measures": [{"name": "revenue", "func": "sum", "column": "total_amount"}]}

    response = client.post("/api/gold/preview", json=body)
    assert response.status_code == 200
    assert response.json()["row_count"] == 7
    assert "GROUP BY" in response.json()["sql"]


def test_gold_preview_unknown_column_is_400(fake_silver, monkeypatch):
    monkeypatch.setattr(gold_service, "_sample", never_called)
    body = {"base": "orders", "group_by": ["region"],
            "measures": [{"name": "revenue", "func": "sum", "column": "total_amount"}]}

    response = client.post("/api/gold/preview", json=body)
    assert response.status_code == 400
    assert "region" in response.json()["detail"]


# ---------- Dashboards ----------

def test_chart_without_dimension_is_422():
    spec = {"title": "Bad", "type": "bar", "table": "sales_by_city", "metric": "revenue"}
    assert client.post("/api/dashboards/chart-data", json=spec).status_code == 422


# ---------- Monitoring ----------

def test_monitoring_bad_run_id_is_400():
    response = client.get("/api/monitoring/runs/not-a-uuid")
    assert response.status_code == 400
    assert "not a valid" in response.json()["detail"]


@pytest.mark.parametrize("limit", [0, 26])
def test_monitoring_limit_out_of_range_is_422(limit):
    assert client.get(f"/api/monitoring/runs?limit={limit}").status_code == 422


def test_monitoring_runs_passes_the_limit(monkeypatch):
    monkeypatch.setattr(monitoring_service, "list_runs", lambda limit: {"pipeline_id": "p", "runs": [], "limit": limit})
    response = client.get("/api/monitoring/runs?limit=3")
    assert response.status_code == 200
    assert response.json()["limit"] == 3