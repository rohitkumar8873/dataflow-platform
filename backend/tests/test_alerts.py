"""Alerts: failed runs, schedule problems and quality drops, plus stopping a running pipeline."""
from types import SimpleNamespace as NS

import pytest

from app.services import alerts_service as al
from app.services import pipeline_service as ps
from app.services.quality_service import build_history


def run(state, at, errors=0, uid=None, tables=None):
    return {"update_id": uid or f"u{at}", "state": state, "started_at": at, "error_count": errors, "tables": tables or []}


def test_only_the_current_failure_streak_alerts():
    assert al.run_alerts([run("COMPLETED", 3), run("FAILED", 2)]) == []
    one = al.run_alerts([run("FAILED", 3, errors=2), run("COMPLETED", 2)])
    assert one[0]["level"] == "critical" and one[0]["title"] == "The latest pipeline run failed"
    assert "2 error(s)" in one[0]["detail"] and one[0]["link"] == "/monitoring"
    # a run still going does not break the streak of finished failures
    two = al.run_alerts([run("RUNNING", 4), run("FAILED", 3), run("FAILED", 2), run("COMPLETED", 1)])
    assert two[0]["title"] == "The last 2 pipeline runs failed"
    assert al.run_alerts([])[0]["kind"] == "no_runs"


def test_schedule_alerts():
    assert al.schedule_alerts({"scheduled": False}) == []
    bad = al.schedule_alerts({"scheduled": True, "paused": False, "alert_emails": ["a@b.co"],
                              "recent_runs": [{"run_id": 9, "state": "FAILED", "started_at": 5, "url": "https://x/9"}]})
    assert [a["kind"] for a in bad] == ["job_failed"] and bad[0]["link"] == "https://x/9"
    quiet = al.schedule_alerts({"scheduled": True, "paused": False, "alert_emails": [],
                                "recent_runs": [{"run_id": 9, "state": "SUCCESS"}]})
    assert [a["kind"] for a in quiet] == ["no_alert_emails"]
    assert [a["kind"] for a in al.schedule_alerts({"scheduled": True, "paused": True, "recent_runs": []})] == ["schedule_paused"]


def table(name, checks):
    return {"table": f"cat.silver.{name}", "is_quarantine": False, "warned_records": 0, "dropped_records": 0,
            "expectations": [{"name": n, "failed_records": f, "passed_records": 100 - f} for n, f in checks]}


def test_quality_alerts_for_new_and_worse_checks_and_a_low_pass_rate():
    runs = [  # newest first
        run("COMPLETED", 2, tables=[table("orders", [("valid_qty", 3), ("valid_id", 20), ("valid_date", 1)])]),
        run("COMPLETED", 1, tables=[table("orders", [("valid_qty", 0), ("valid_id", 4), ("valid_date", 1)])]),
    ]
    history = build_history(runs, {("orders", "valid_qty"): "drop"})
    alerts = al.quality_alerts(history)
    kinds = {a["kind"]: a for a in alerts}
    assert kinds["check_started_failing"]["title"] == "Check valid_qty on orders started failing"
    assert "Action: drop." in kinds["check_started_failing"]["detail"]
    assert kinds["check_worse"]["detail"].startswith("20 row(s) failed in the latest run, up from 4")
    assert "pass_rate_low" in kinds  # 276 of 300 passed = 92%


def test_small_changes_do_not_alert():
    runs = [run("COMPLETED", 2, tables=[table("orders", [("valid_id", 3)])]),
            run("COMPLETED", 1, tables=[table("orders", [("valid_id", 2)])])]
    assert al.quality_alerts(build_history(runs)) == []


def test_build_alerts_sorts_and_counts():
    result = al.build_alerts([run("FAILED", 5)], {"scheduled": True, "paused": True}, None, ["note"])
    assert [a["level"] for a in result["alerts"]] == ["critical", "info"]
    assert result["counts"] == {"critical": 1, "warning": 0, "info": 1} and result["notes"] == ["note"]


def test_get_alerts_survives_a_failed_read(monkeypatch):
    def broken(limit):
        raise RuntimeError("warehouse asleep")
    monkeypatch.setattr(al.monitoring_service, "full_runs", broken)
    monkeypatch.setattr(al.schedule_service, "get_schedule", lambda: {"scheduled": False})
    result = al.get_alerts()
    assert result["alerts"] == [] and "warehouse asleep" in result["notes"][0]


class FakePipelines:
    def __init__(self, state):
        self.state, self.stopped = state, []

    def get(self, pipeline_id):
        latest = [NS(update_id="up-1", state=NS(value=self.state))] if self.state else []
        return NS(latest_updates=latest)

    def stop(self, pipeline_id):
        self.stopped.append(pipeline_id)


@pytest.fixture
def pipelines(monkeypatch):
    def make(state):
        fake = FakePipelines(state)
        monkeypatch.setattr(ps, "existing_pipeline_id", lambda: "pipe-1")
        monkeypatch.setattr(ps, "get_workspace_client", lambda: NS(pipelines=fake))
        return fake
    return make


def test_stop_cancels_the_active_run(pipelines):
    fake = pipelines("RUNNING")
    assert ps.stop_bronze_pipeline() == {"pipeline_id": "pipe-1", "update_id": "up-1", "state": "STOPPING"}
    assert fake.stopped == ["pipe-1"]
    stopping = pipelines("STOPPING")
    ps.stop_bronze_pipeline()
    assert stopping.stopped == []  # already on its way


@pytest.mark.parametrize("state", ["COMPLETED", None])
def test_stop_when_nothing_runs_explains(pipelines, state):
    pipelines(state)
    with pytest.raises(ValueError, match="not running"):
        ps.stop_bronze_pipeline()
