"""Data quality history: per-check results across runs, built from run summaries (no Databricks)."""
from app.services import quality_service as qs


def run(uid, started, orders_failed, extra=None):
    tables = [
        {"table": "c.silver.orders", "is_quarantine": False, "warned_records": orders_failed, "dropped_records": 1,
         "expectations": [{"name": "valid_qty", "passed_records": 100 - orders_failed, "failed_records": orders_failed},
                          {"name": "valid_id", "passed_records": 99, "failed_records": 1}]},
        {"table": "c.silver.orders_quarantine", "is_quarantine": True, "warned_records": 0, "dropped_records": 0,
         "expectations": []},
    ]
    if extra:
        tables.append(extra)
    return {"update_id": uid, "started_at": started, "state": "COMPLETED", "tables": tables}


def test_history_lines_up_checks_by_run_oldest_first():
    newest_first = [run("r3", 3000, 6), run("r2", 2000, 2), run("r1", 1000, 4)]
    history = qs.build_history(newest_first, {("orders", "valid_qty"): "warn"})

    assert [r["update_id"] for r in history["runs"]] == ["r1", "r2", "r3"]
    assert [r["warned_records"] for r in history["runs"]] == [4, 2, 6]  # quarantine table not counted
    qty = next(c for c in history["checks"] if c["check"] == "valid_qty")
    assert [p["failed"] for p in qty["series"]] == [4, 2, 6]
    assert (qty["latest_failed"], qty["change"], qty["trend"], qty["action"]) == (6, 4, "up", "warn")
    assert qty["failing_runs"] == 3 and qty["pass_rate"] == 96.0
    assert history["checks"][0]["check"] == "valid_qty"  # most failing first


def test_summary_and_new_or_missing_checks():
    new_table = {"table": "c.silver.stock", "is_quarantine": False, "warned_records": 0, "dropped_records": 0,
                 "expectations": [{"name": "valid_sku", "passed_records": 10, "failed_records": 0}]}
    history = qs.build_history([run("r2", 2000, 0, new_table), run("r1", 1000, 3)])
    checks = {c["check"]: c for c in history["checks"]}
    assert checks["valid_sku"]["trend"] == "new" and checks["valid_sku"]["series"][0] is None
    assert checks["valid_qty"]["trend"] == "down"
    summary = history["summary"]
    assert summary["runs"] == 2 and summary["checks"] == 3
    assert summary["failing_now"] == 1  # only valid_id still fails
    assert (summary["latest_failed"], summary["previous_failed"]) == (1, 4)
    assert summary["latest_pass_rate"] == round(100 * 209 / 210, 2)


def test_empty_history():
    history = qs.build_history([])
    assert history["runs"] == [] and history["checks"] == []
    assert history["summary"]["latest_pass_rate"] is None


def test_quality_history_reads_runs_and_actions(monkeypatch):
    monkeypatch.setattr(qs.monitoring_service, "full_runs", lambda limit: ("pid", [run("r1", 1000, 2)]))
    monkeypatch.setattr(qs.silver_service, "list_configs", lambda: [
        {"source_name": "orders", "config": {"expectations": [{"name": "valid_id", "action": "drop"}]}}])
    history = qs.quality_history(100)  # capped
    assert history["pipeline_id"] == "pid"
    assert {c["check"]: c["action"] for c in history["checks"]} == {"valid_qty": None, "valid_id": "drop"}

    def broken():
        raise RuntimeError("warehouse asleep")
    monkeypatch.setattr(qs.silver_service, "list_configs", broken)
    assert qs.quality_history(5)["checks"]  # still works without actions
