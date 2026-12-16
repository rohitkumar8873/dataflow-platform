"""Pipeline schedule: cron building, next run times and the job calls, with a fake Databricks client."""
from datetime import datetime, timezone
from types import SimpleNamespace as NS

import pytest
from pydantic import ValidationError

from app.schemas.schedule import ScheduleRequest
from app.services import schedule_service as ss
from databricks.sdk.service.jobs import PauseStatus

NOW = datetime(2026, 12, 16, 13, 10, tzinfo=timezone.utc)  # Wed 18:40 in Asia/Kolkata


def test_old_time_zone_names_are_mapped():
    assert ScheduleRequest(timezone="Asia/Calcutta").timezone == "Asia/Kolkata"


@pytest.mark.parametrize("schedule, cron", [
    (ScheduleRequest(frequency="hourly", every_hours=6, minute=15), "0 15 0/6 * * ?"),
    (ScheduleRequest(frequency="daily", hour=6, minute=30), "0 30 6 * * ?"),
    (ScheduleRequest(frequency="weekly", hour=9, minute=0, days=["FRI", "MON"]), "0 0 9 ? * MON,FRI"),
])
def test_cron_round_trip(schedule, cron):
    assert ss.to_cron(schedule) == cron
    back = ss.from_cron(cron, "UTC", False)
    assert ss.to_cron(back) == cron


def test_custom_cron_is_not_guessed():
    assert ss.from_cron("0 0/5 * * * ?", "UTC", False) is None
    assert ss.from_cron("not a cron", "UTC", False) is None


def test_describe_in_plain_words():
    assert ss.describe(ScheduleRequest(frequency="daily", hour=6, minute=5, timezone="Asia/Kolkata")) == \
        "Runs every day at 06:05 (Asia/Kolkata)"
    assert ss.describe(ScheduleRequest(frequency="hourly", every_hours=1, minute=0)) == "Runs every hour at :00 (UTC)"
    assert ss.describe(ScheduleRequest(frequency="weekly", days=["SUN", "MON"], hour=9, minute=0)) == \
        "Runs every Mon, Sun at 09:00 (UTC)"


def test_next_runs_in_the_schedule_time_zone():
    daily = ScheduleRequest(frequency="daily", hour=6, minute=0, timezone="Asia/Kolkata")
    assert ss.next_runs(daily, NOW) == ["2026-12-17T06:00:00+05:30", "2026-12-18T06:00:00+05:30",
                                        "2026-12-19T06:00:00+05:30"]
    hourly = ScheduleRequest(frequency="hourly", every_hours=6, minute=0, timezone="Asia/Kolkata")
    assert ss.next_runs(hourly, NOW)[0] == "2026-12-17T00:00:00+05:30"
    weekly = ScheduleRequest(frequency="weekly", days=["MON"], hour=9, minute=0, timezone="UTC")
    assert ss.next_runs(weekly, NOW) == ["2026-12-21T09:00:00+00:00", "2026-12-28T09:00:00+00:00",
                                         "2027-01-04T09:00:00+00:00"]


@pytest.mark.parametrize("bad", [
    {"frequency": "hourly", "every_hours": 5},
    {"timezone": "Mars/Base"},
    {"frequency": "weekly", "days": []},
    {"hour": 24},
])
def test_bad_schedules_are_refused(bad):
    with pytest.raises(ValidationError):
        ScheduleRequest(**bad)


class FakeJobs:
    def __init__(self, existing=None):
        self.jobs = dict(existing or {})
        self.calls = []

    def list(self, name=None):
        return [NS(job_id=i) for i, s in self.jobs.items() if s.name == name]

    def get(self, job_id):
        return NS(settings=self.jobs[job_id])

    def create(self, **kwargs):
        self.calls.append("create")
        self.jobs[1] = NS(**kwargs)
        return NS(job_id=1)

    def reset(self, job_id, new_settings):
        self.calls.append("reset")
        self.jobs[job_id] = new_settings

    def update(self, job_id, new_settings):
        self.calls.append("update")
        self.jobs[job_id].schedule = new_settings.schedule

    def delete(self, job_id):
        self.calls.append("delete")
        del self.jobs[job_id]

    def list_runs(self, job_id, limit):
        return [NS(run_id=7, start_time=1, end_time=2, state=NS(result_state=NS(value="SUCCESS"), life_cycle_state=None),
                   trigger=NS(value="PERIODIC"), run_page_url="https://x/run/7")]


@pytest.fixture
def fake(monkeypatch):
    jobs = FakeJobs()
    monkeypatch.setattr(ss, "get_workspace_client", lambda: NS(jobs=jobs))
    monkeypatch.setattr(ss.pipeline_service, "deploy_bronze_pipeline", lambda: {"pipeline_id": "pipe-1"})
    return jobs


def test_no_schedule_yet(fake):
    assert ss.get_schedule()["scheduled"] is False


def test_save_creates_then_resets_and_pause_and_delete(fake):
    result = ss.save_schedule(ScheduleRequest(frequency="daily", hour=6, minute=0, timezone="Asia/Kolkata"))
    assert fake.calls == ["create"]
    job = fake.jobs[1]
    assert job.tasks[0].pipeline_task.pipeline_id == "pipe-1" and job.max_concurrent_runs == 1
    assert job.tags == {"created_by": "dataflow"}
    assert result["scheduled"] and result["cron"] == "0 0 6 * * ?" and len(result["next_runs"]) == 3
    assert result["recent_runs"][0]["state"] == "SUCCESS"

    ss.save_schedule(ScheduleRequest(frequency="hourly", every_hours=2, minute=0))
    assert fake.calls[-1] == "reset" and len(fake.jobs) == 1

    paused = ss.set_paused(True)
    assert fake.jobs[1].schedule.pause_status == PauseStatus.PAUSED
    assert paused["paused"] is True and paused["next_runs"] == []

    assert ss.delete_schedule()["deleted"] is True and fake.jobs == {}
    assert ss.delete_schedule()["deleted"] is False


def test_pause_without_a_schedule_explains(fake):
    with pytest.raises(ValueError, match="no schedule"):
        ss.set_paused(True)


def test_failure_emails_are_checked_and_cleaned():
    s = ScheduleRequest(alert_emails=[" ops@example.com ", "", "OPS@example.com", "dev@example.org"])
    assert s.alert_emails == ["ops@example.com", "dev@example.org"]
    for bad in (["not-an-email"], ["a@b"], ["x@example.com, y@example.com"], [f"u{i}@example.com" for i in range(6)]):
        with pytest.raises(ValidationError):
            ScheduleRequest(alert_emails=bad)


def test_failure_emails_go_on_the_job_and_come_back(fake):
    result = ss.save_schedule(ScheduleRequest(alert_emails=["ops@example.com"]))
    assert fake.jobs[1].email_notifications.on_failure == ["ops@example.com"]
    assert result["alert_emails"] == ["ops@example.com"]
    assert result["schedule"]["alert_emails"] == ["ops@example.com"]
    assert ss.set_paused(True)["alert_emails"] == ["ops@example.com"]  # pausing keeps them

    cleared = ss.save_schedule(ScheduleRequest())
    assert fake.jobs[1].email_notifications is None and cleared["alert_emails"] == []
