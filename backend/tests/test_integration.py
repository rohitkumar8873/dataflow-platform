"""Smoke tests against the REAL Databricks workspace. Read-only.

Skipped by default (see pytest.ini). Run on purpose with:  pytest -m integration -v
They use the SQL warehouse, so they count against the Free Edition quota and can be slow on a cold start.
"""
import pytest

from app.core.ai_sql_guard import check_sql
from app.core.config import get_settings
from app.services import databricks_service, monitoring_service

pytestmark = pytest.mark.integration


def test_warehouse_answers_a_trivial_query():
    assert databricks_service.query_rows("SELECT 1 AS ok") == [{"ok": 1}]


def test_gold_table_is_queryable_through_the_ai_guard():
    s = get_settings()
    sql = check_sql(f"SELECT * FROM {s.databricks_catalog}.{s.databricks_gold_schema}.sales_by_city",
                    s.databricks_catalog, {s.databricks_gold_schema}, max_rows=5)
    result = databricks_service.run_query_with_timeout(sql, timeout_seconds=60, max_rows=5)
    assert 0 < result["row_count"] <= 5
    assert "city" in result["columns"]


def test_monitoring_reads_the_latest_run():
    data = monitoring_service.list_runs(1)
    assert data["pipeline_id"]
    assert len(data["runs"]) == 1
    assert data["runs"][0]["state"] in {"COMPLETED", "FAILED", "CANCELED", "RUNNING", "QUEUED",
                                         "CREATED", "WAITING_FOR_RESOURCES", "INITIALIZING",
                                         "SETTING_UP_TABLES", "STOPPING", "RESETTING"}