"""Scheduled pipeline runs: one Databricks job per catalog that starts the DataFlow pipeline on a cron.

The app only manages the job it created (found by its name, tagged created_by=dataflow). The schedule is kept
to simple patterns (every N hours, daily, weekly) so it can be shown back in plain words, and the next run
times are worked out here without extra libraries. Failure emails use the job's own email notifications,
so Databricks sends them and the app needs no mail service or extra secrets. Saving a schedule deploys the pipeline first, so the
scheduled runs use the latest pipeline code; Silver and Gold rules are read from the metadata tables at run time.
"""
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from databricks.sdk.service.jobs import (
    CronSchedule, JobEmailNotifications, JobSettings, NotebookTask, PauseStatus, PipelineTask, RunIf, Task, TaskDependency,
)

from app.core.config import get_settings
from app.schemas.schedule import ScheduleRequest
from app.services import pipeline_service
from app.services.databricks_service import get_workspace_client

DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
TAG = {"created_by": "dataflow"}
RECENT_RUNS = 5
NEXT_RUNS = 3


def job_name() -> str:
    return f"{get_settings().databricks_bronze_pipeline_name} schedule"


# ---------- Schedule <-> Quartz cron (Databricks uses Quartz: sec min hour day-of-month month day-of-week) ----------
def to_cron(s: ScheduleRequest) -> str:
    if s.frequency == "hourly":
        return f"0 {s.minute} 0/{s.every_hours} * * ?"
    if s.frequency == "daily":
        return f"0 {s.minute} {s.hour} * * ?"
    days = ",".join(d for d in DAYS if d in s.days)
    return f"0 {s.minute} {s.hour} ? * {days}"


def from_cron(cron: str, tz: str, paused: bool) -> ScheduleRequest | None:
    """Reads back a cron this app wrote. Anything else (edited in Databricks) returns None."""
    parts = cron.split()
    if len(parts) != 6 or parts[0] != "0" or parts[4] != "*":
        return None
    _, minute, hour, dom, _, dow = parts
    try:
        if hour.startswith("0/") and dom == "*" and dow == "?":
            return ScheduleRequest(frequency="hourly", every_hours=int(hour[2:]), minute=int(minute), timezone=tz, paused=paused)
        if dom == "*" and dow == "?":
            return ScheduleRequest(frequency="daily", hour=int(hour), minute=int(minute), timezone=tz, paused=paused)
        if dom == "?":
            return ScheduleRequest(frequency="weekly", hour=int(hour), minute=int(minute), days=dow.split(","),
                                   timezone=tz, paused=paused)
    except ValueError:
        return None
    return None


def describe(s: ScheduleRequest) -> str:
    at = f"{s.hour:02d}:{s.minute:02d}"
    if s.frequency == "hourly":
        every = "every hour" if s.every_hours == 1 else f"every {s.every_hours} hours"
        return f"Runs {every} at :{s.minute:02d} ({s.timezone})"
    if s.frequency == "daily":
        return f"Runs every day at {at} ({s.timezone})"
    names = {"MON": "Mon", "TUE": "Tue", "WED": "Wed", "THU": "Thu", "FRI": "Fri", "SAT": "Sat", "SUN": "Sun"}
    return f"Runs every {', '.join(names[d] for d in DAYS if d in s.days)} at {at} ({s.timezone})"


def next_runs(s: ScheduleRequest, now: datetime | None = None, count: int = NEXT_RUNS) -> list[str]:
    """The next start times as ISO strings in the schedule's time zone."""
    tz = ZoneInfo(s.timezone)
    local = (now or datetime.now(timezone.utc)).astimezone(tz).replace(second=0, microsecond=0)
    found: list[str] = []
    day = local.replace(hour=0, minute=0)
    for _ in range(7 * count + 1):  # enough days for `count` weekly runs on a single day
        if s.frequency == "hourly":
            hours = range(0, 24, s.every_hours)
        elif s.frequency == "daily" or DAYS[day.weekday()] in s.days:
            hours = [s.hour]
        else:
            hours = []
        for h in hours:
            start = datetime(day.year, day.month, day.day, h, s.minute, tzinfo=tz)
            if start > local:
                found.append(start.isoformat())
                if len(found) == count:
                    return found
        day = (day + timedelta(days=1)).replace(hour=0, minute=0)
    return found


# ---------- The job ----------
def _find_job():
    for job in get_workspace_client().jobs.list(name=job_name()):
        return job
    return None


def _recent_runs(job_id: int) -> list[dict]:
    runs = []
    for run in get_workspace_client().jobs.list_runs(job_id=job_id, limit=RECENT_RUNS):
        state = run.state
        runs.append({
            "run_id": run.run_id,
            "started_at": run.start_time,
            "ended_at": run.end_time or None,
            "state": (state.result_state or state.life_cycle_state).value if state and (state.result_state or state.life_cycle_state) else None,
            "trigger": run.trigger.value if run.trigger else None,
            "url": run.run_page_url,
        })
        if len(runs) == RECENT_RUNS:
            break
    return runs


def get_schedule() -> dict:
    job = _find_job()
    if not job:
        return {"job_name": job_name(), "scheduled": False}
    full = get_workspace_client().jobs.get(job.job_id)
    cron = full.settings.schedule if full.settings else None
    emails = _alert_emails(full.settings)
    if not cron:
        return {"job_name": job_name(), "job_id": job.job_id, "scheduled": False, "recent_runs": _recent_runs(job.job_id)}
    api_sources = [task.task_key[len(API_TASK_PREFIX):] for task in (full.settings.tasks or [])
                   if task.task_key.startswith(API_TASK_PREFIX)]
    paused = cron.pause_status == PauseStatus.PAUSED
    parsed = from_cron(cron.quartz_cron_expression, cron.timezone_id, paused)
    if parsed:
        parsed.alert_emails = emails
    return {
        "job_name": job_name(),
        "job_id": job.job_id,
        "scheduled": True,
        "paused": paused,
        "cron": cron.quartz_cron_expression,
        "timezone": cron.timezone_id,
        "schedule": parsed.model_dump() if parsed else None,
        "description": describe(parsed) if parsed else f"Custom cron {cron.quartz_cron_expression} ({cron.timezone_id})",
        "next_runs": [] if paused or not parsed else next_runs(parsed),
        "alert_emails": emails,
        "api_sources": api_sources,
        "recent_runs": _recent_runs(job.job_id),
    }


def _alert_emails(settings) -> list[str]:
    notes = getattr(settings, "email_notifications", None) if settings else None
    return list(getattr(notes, "on_failure", None) or [])


API_TASK_PREFIX = "api_"


def _api_tasks(notebook_path: str | None, params: list[dict]) -> list[Task]:
    """One notebook task per saved API source, one after another (Free Edition limits parallel tasks).
    ALL_DONE: a failing API doesn't stop the others or the pipeline; the run still shows as failed."""
    tasks: list[Task] = []
    for p in params:
        tasks.append(Task(
            task_key=f"{API_TASK_PREFIX}{p['source_name']}",
            notebook_task=NotebookTask(notebook_path=notebook_path, base_parameters=p),
            depends_on=[TaskDependency(task_key=tasks[-1].task_key)] if tasks else None,
            run_if=RunIf.ALL_DONE if tasks else None,
            timeout_seconds=900,
        ))
    return tasks


def _settings(pipeline_id: str, s: ScheduleRequest, notebook_path: str | None = None,
              api_params: list[dict] | None = None) -> JobSettings:
    api = _api_tasks(notebook_path, api_params or [])
    pipeline = Task(task_key="refresh_pipeline", pipeline_task=PipelineTask(pipeline_id=pipeline_id),
                    depends_on=[TaskDependency(task_key=api[-1].task_key)] if api else None,
                    run_if=RunIf.ALL_DONE if api else None)
    return JobSettings(
        name=job_name(),
        tasks=[*api, pipeline],
        schedule=CronSchedule(
            quartz_cron_expression=to_cron(s),
            timezone_id=s.timezone,
            pause_status=PauseStatus.PAUSED if s.paused else PauseStatus.UNPAUSED,
        ),
        max_concurrent_runs=1,  # never start a run while the last one is still going
        tags=TAG,
        email_notifications=JobEmailNotifications(on_failure=s.alert_emails) if s.alert_emails else None,
    )


def save_schedule(s: ScheduleRequest) -> dict:
    from app.services import api_notebook_service, api_saved_service  # late import: they import this module's users

    pipeline_id = pipeline_service.deploy_bronze_pipeline()["pipeline_id"]  # scheduled runs use the latest code
    api_params = api_saved_service.scheduled_params()
    notebook_path = api_notebook_service.deploy_notebook() if api_params else None
    client = get_workspace_client()
    settings = _settings(pipeline_id, s, notebook_path, api_params)
    job = _find_job()
    if job:
        client.jobs.reset(job.job_id, new_settings=settings)
    else:
        client.jobs.create(**{k: getattr(settings, k) for k in ("name", "tasks", "schedule", "max_concurrent_runs", "tags", "email_notifications")})
    return get_schedule()


def resync() -> dict | None:
    """Rebuild the job's tasks after saved API sources change, keeping its schedule. No job: nothing to do."""
    job = _find_job()
    if not job:
        return None
    current = get_schedule()
    s = ScheduleRequest(**current["schedule"]) if current.get("schedule") else None
    if s is None:  # a cron edited in Databricks: leave that job alone
        return current
    return save_schedule(s)


def set_paused(paused: bool) -> dict:
    job = _find_job()
    if not job:
        raise ValueError("There is no schedule yet. Save one first.")
    cron = get_workspace_client().jobs.get(job.job_id).settings.schedule
    if not cron:
        raise ValueError("The job has no schedule. Save one first.")
    cron.pause_status = PauseStatus.PAUSED if paused else PauseStatus.UNPAUSED
    get_workspace_client().jobs.update(job.job_id, new_settings=JobSettings(schedule=cron))
    return get_schedule()


def delete_schedule() -> dict:
    """Removes the job this app created. The pipeline and its tables are not touched."""
    job = _find_job()
    if job:
        get_workspace_client().jobs.delete(job.job_id)
    return {"job_name": job_name(), "scheduled": False, "deleted": bool(job)}
