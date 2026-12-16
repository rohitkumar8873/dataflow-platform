"""Alerts: what needs attention now, worked out from data the app already reads.

Sources: the latest pipeline runs (Pipeline Monitoring), the schedule job, and the quality history of each
Silver check. Nothing is stored and no mail service is used; failure emails come from the schedule job's own
Databricks email notifications. Each part is read on its own, so one failed read becomes a note, not an error.
"""
from app.services import monitoring_service, quality_service, schedule_service

RUNS = 10
PASS_RATE_FLOOR = 95.0  # warn when the latest run passes fewer rows than this, in percent
JUMP_ROWS = 5  # a check gets "worse" when its failed rows at least double and grow by this many
BAD_JOB_STATES = {"FAILED", "TIMEDOUT", "INTERNAL_ERROR", "CANCELED"}
LEVELS = {"critical": 0, "warning": 1, "info": 2}


def _alert(level: str, kind: str, title: str, detail: str, link: str, at=None, key: str = "") -> dict:
    return {"id": f"{kind}:{key}" if key else kind, "level": level, "kind": kind, "title": title,
            "detail": detail, "link": link, "at": at}


def run_alerts(runs: list[dict]) -> list[dict]:
    """runs: newest first. Only the current streak counts: a failure followed by a good run is history."""
    finished = [r for r in runs if r.get("state") in ("COMPLETED", "FAILED", "CANCELED")]
    if not runs:
        return [_alert("info", "no_runs", "The pipeline has not run yet",
                       "Register a source on Bronze and click Run pipeline, or save a schedule.", "/bronze")]
    streak = 0
    for r in finished:
        if r.get("state") != "FAILED":
            break
        streak += 1
    if not streak:
        return []
    latest = finished[0]
    errors = latest.get("error_count") or 0
    title = "The latest pipeline run failed" if streak == 1 else f"The last {streak} pipeline runs failed"
    detail = (f"{errors} error(s) in the latest run. " if errors else "") + \
        "Open Pipeline Monitoring and click Details on that run to read the error."
    return [_alert("critical", "run_failed", title, detail, "/monitoring", latest.get("started_at"), latest.get("update_id", ""))]


def schedule_alerts(schedule: dict) -> list[dict]:
    if not schedule.get("scheduled"):
        return []
    out = []
    recent = schedule.get("recent_runs") or []
    last = next((r for r in recent if r.get("state")), None)
    if last and last["state"] in BAD_JOB_STATES:
        out.append(_alert("critical", "job_failed", "The last scheduled run did not succeed",
                          f"Databricks reports {last['state']}. Open the run in Databricks for the details.",
                          last.get("url") or "/monitoring", last.get("started_at"), str(last.get("run_id", ""))))
    if schedule.get("paused"):
        out.append(_alert("info", "schedule_paused", "The schedule is paused",
                          "No runs start until you click Resume on Pipeline Monitoring.", "/monitoring"))
    elif not schedule.get("alert_emails"):
        out.append(_alert("info", "no_alert_emails", "No one is emailed when a scheduled run fails",
                          "Add an email address on the Schedule card to get one from Databricks.", "/monitoring"))
    return out


def quality_alerts(history: dict) -> list[dict]:
    """history: quality_service.build_history output."""
    out = []
    runs = history.get("runs") or []
    at = runs[-1]["started_at"] if runs else None
    for c in history.get("checks") or []:
        latest, change = c.get("latest_failed"), c.get("change")
        if not latest or change is None or change <= 0:
            continue
        previous = latest - change
        name = f"{c['check']} on {c['table']}"
        action = f" Action: {c['action']}." if c.get("action") else ""
        if previous == 0:
            out.append(_alert("warning", "check_started_failing", f"Check {name} started failing",
                              f"{latest} row(s) failed in the latest run and none in the run before.{action}",
                              "/quality", at, f"{c['table']}.{c['check']}"))
        elif latest >= 2 * previous and change >= JUMP_ROWS:
            out.append(_alert("warning", "check_worse", f"More rows fail check {name}",
                              f"{latest} row(s) failed in the latest run, up from {previous}.{action}",
                              "/quality", at, f"{c['table']}.{c['check']}"))
    rate = (history.get("summary") or {}).get("latest_pass_rate")
    if rate is not None and rate < PASS_RATE_FLOOR:
        out.append(_alert("warning", "pass_rate_low", f"Only {rate}% of rows passed the quality checks",
                          f"The latest run is below {PASS_RATE_FLOOR:g}%. Open Data Quality to see which checks fail.",
                          "/quality", at))
    return out


def build_alerts(runs: list[dict] | None, schedule: dict | None, history: dict | None, notes: list[str]) -> dict:
    alerts = []
    if runs is not None:
        alerts += run_alerts(runs)
    if schedule is not None:
        alerts += schedule_alerts(schedule)
    if history is not None:
        alerts += quality_alerts(history)
    alerts.sort(key=lambda a: (LEVELS[a["level"]], -(a["at"] or 0)))
    counts = {level: sum(1 for a in alerts if a["level"] == level) for level in LEVELS}
    return {"alerts": alerts, "counts": counts, "notes": notes}


def get_alerts() -> dict:
    notes: list[str] = []
    runs = schedule = history = None
    try:
        _, runs = monitoring_service.full_runs(RUNS)
    except Exception as exc:  # noqa: BLE001 - each part is optional
        notes.append(f"Pipeline runs could not be read: {exc}")
    try:
        schedule = schedule_service.get_schedule()
    except Exception as exc:  # noqa: BLE001
        notes.append(f"The schedule could not be read: {exc}")
    if runs is not None:
        try:
            history = quality_service.build_history(runs, quality_service._actions())
        except Exception as exc:  # noqa: BLE001
            notes.append(f"Data quality could not be checked: {exc}")
    return build_alerts(runs, schedule, history, notes)
