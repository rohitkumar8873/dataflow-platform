"""Monitoring turns raw pipeline events into per-table results. These tests use hand-made events."""
from datetime import datetime, timezone

import pytest

from app.services.monitoring_service import _flow_results, _uuid

RUN = "1d216624-c85c-49f5-88b4-9532749b4e0e"


def event(second: int, flow: str, status: str | None, rows: int | None = None, quality: str | None = None) -> dict:
    return {
        "update_id": RUN, "timestamp": datetime(2026, 12, 12, 16, 26, second, tzinfo=timezone.utc),
        "event_type": "flow_progress", "level": "INFO", "message": "", "flow_name": flow,
        "run_state": None, "flow_status": status, "rows_written": rows, "data_quality": quality,
    }


def test_flow_results_per_table():
    rows = [
        event(1, "dataflow.silver.orders", "RUNNING"),
        event(2, "dataflow.silver.orders", "COMPLETED", 17,
              '{"dropped_records": 1, "expectations": [{"name": "positive_quantity", '
              '"passed_records": 17, "failed_records": 1}]}'),
        event(3, "dataflow.silver.orders_quarantine", "COMPLETED", 1),
        event(4, "dataflow.gold.sales_by_city", "COMPLETED", 7),
        event(5, "dataflow.gold.sales_by_city", None),  # a later event with no status
        event(6, "pipelines.flowTimeMetrics.missingFlowName", None),  # bookkeeping, not a table
    ]
    tables = {t["table"]: t for t in _flow_results(rows)}

    assert set(tables) == {"dataflow.silver.orders", "dataflow.silver.orders_quarantine",
                           "dataflow.gold.sales_by_city"}
    assert tables["dataflow.gold.sales_by_city"]["status"] == "COMPLETED"
    assert tables["dataflow.gold.sales_by_city"]["rows_written"] == 7
    orders = tables["dataflow.silver.orders"]
    assert (orders["rows_written"], orders["dropped_records"]) == (17, 1)
    assert orders["expectations"] == [{"name": "positive_quantity", "passed_records": 17, "failed_records": 1}]
    assert tables["dataflow.silver.orders_quarantine"]["is_quarantine"] is True


def test_streaming_batches_are_added_up_when_the_final_event_has_no_count():
    rows = [
        event(1, "dataflow.bronze.orders", "RUNNING", 9),
        event(2, "dataflow.bronze.orders", "RUNNING", 10),
        event(3, "dataflow.bronze.orders", "COMPLETED"),
    ]
    assert _flow_results(rows)[0]["rows_written"] == 19


def test_valid_run_id_is_accepted():
    assert _uuid(RUN) == RUN


@pytest.mark.parametrize("bad", ["", "not-a-uuid", f"{RUN}' OR '1'='1", RUN.upper()])
def test_bad_run_ids_are_refused(bad):
    with pytest.raises(ValueError):
        _uuid(bad)