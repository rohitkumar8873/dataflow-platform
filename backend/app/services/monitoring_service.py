"""Pipeline monitoring: read-only views of the pipeline's run history and event log.

- The run list comes from the pipelines API (`list_updates`), which is fast and needs no warehouse.
- Durations, rows and data quality come from the official `event_log()` SQL function, filtered in
  Databricks to just the runs we need. (The paged REST event API stalled too often to rely on.)
- Finished runs never change, so their summaries are cached in memory after the first read.
"""
import json
import re
from datetime import datetime

from app.services.databricks_service import get_workspace_client, query_rows, workspace_key
from app.services.pipeline_service import _bronze_pipeline_id

TERMINAL_STATES = {"COMPLETED", "FAILED", "CANCELED"}
FLOW_DONE = {"COMPLETED", "FAILED", "SKIPPED", "STOPPED", "EXCLUDED"}
MAX_ERRORS = 10
MAX_EVENT_ROWS = 5000
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

_finished_runs: dict[str, dict] = {}  # "workspace:update_id" -> full summary (finished runs never change)


def _run_key(update_id: str) -> str:
    """Cache key per workspace, so one workspace never reads another's run from the cache."""
    return f"{workspace_key()}:{update_id}"


def _uuid(value: str) -> str:
    """Ids are put into the SQL text, so only accept real UUIDs."""
    if not UUID.match(value or ""):
        raise ValueError(f"'{value}' is not a valid pipeline or run id.")
    return value


def _event_rows(pipeline_id: str, update_ids: list[str]) -> list[dict]:
    """The events of the given runs, oldest first: run states, per-table progress and errors."""
    ids = ", ".join(f"'{_uuid(u)}'" for u in update_ids)
    statement = f"""
        SELECT origin.update_id AS update_id,
               timestamp,
               event_type,
               level,
               message,
               origin.flow_name AS flow_name,
               details:update_progress.state AS run_state,
               details:flow_progress.status AS flow_status,
               CAST(details:flow_progress.metrics.num_output_rows AS BIGINT) AS rows_written,
               details:flow_progress.data_quality AS data_quality
        FROM event_log('{_uuid(pipeline_id)}')
        WHERE origin.update_id IN ({ids})
          AND (event_type IN ('update_progress', 'flow_progress') OR level = 'ERROR')
        ORDER BY timestamp
    """
    return query_rows(statement, max_rows=MAX_EVENT_ROWS)


def _ms(value) -> int:
    if isinstance(value, datetime):
        return int(value.timestamp() * 1000)
    return int(datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp() * 1000)


def _quality(row: dict) -> dict | None:
    raw = row.get("data_quality")
    if not raw:
        return None
    return json.loads(raw) if isinstance(raw, str) else raw


def _flow_results(rows: list[dict]) -> list[dict]:
    """Per table (flow): final status, rows written and data quality for one run."""
    by_flow: dict[str, list[dict]] = {}
    for r in rows:  # oldest first
        name = r.get("flow_name")
        # skip Databricks' own bookkeeping flows such as 'pipelines.flowTimeMetrics...'
        if r.get("event_type") == "flow_progress" and name and not name.startswith("pipelines."):
            by_flow.setdefault(name, []).append(r)

    results = []
    for name, progress in sorted(by_flow.items()):
        done = [p for p in progress if p.get("flow_status") in FLOW_DONE]
        final = done[-1] if done else progress[-1]
        statuses = [p["flow_status"] for p in progress if p.get("flow_status")]
        # Prefer the final event's numbers; otherwise add up the per-batch events.
        rows_written = final.get("rows_written")
        if rows_written is None:
            rows_written = sum(p.get("rows_written") or 0 for p in progress)
        quality = [q for q in (_quality(final),) if q] or [q for q in map(_quality, progress) if q]
        expectations: dict[str, dict] = {}
        for dq in quality:
            for exp in dq.get("expectations") or []:
                item = expectations.setdefault(exp.get("name"), {"name": exp.get("name"), "passed_records": 0, "failed_records": 0})
                item["passed_records"] += exp.get("passed_records") or 0
                item["failed_records"] += exp.get("failed_records") or 0
        results.append({
            "table": name,
            "status": final.get("flow_status") or (statuses[-1] if statuses else None),
            "rows_written": int(rows_written),
            "dropped_records": sum(dq.get("dropped_records") or 0 for dq in quality),
            "warned_records": sum(dq.get("warned_records") or 0 for dq in quality),
            "is_quarantine": name.endswith("_quarantine"),
            "expectations": list(expectations.values()),
        })
    return results


def _summarise_run(update, rows: list[dict]) -> dict:
    mine = [r for r in rows if r.get("update_id") == update.update_id]
    ends = [_ms(r["timestamp"]) for r in mine
            if r.get("event_type") == "update_progress" and r.get("run_state") in TERMINAL_STATES]
    ended = max(ends) if ends else None
    started = update.creation_time
    flows = _flow_results(mine)
    errors = [(r.get("message") or "")[:500] for r in mine if r.get("level") == "ERROR"]
    return {
        "update_id": update.update_id,
        "state": update.state.value if update.state else None,
        "cause": update.cause.value if update.cause else None,
        "full_refresh": bool(update.full_refresh),
        "started_at": started,
        "ended_at": ended,
        "duration_seconds": round((ended - started) / 1000, 1) if ended and started else None,
        "error_count": len(errors),
        "errors": errors[:MAX_ERRORS],
        "tables": flows,
        "rows_written": sum(f["rows_written"] for f in flows if not f["is_quarantine"]),
        "quarantined_rows": sum(f["rows_written"] for f in flows if f["is_quarantine"]),
        "dropped_records": sum(f["dropped_records"] for f in flows),
    }


def _remember(summary: dict) -> dict:
    if summary["state"] in TERMINAL_STATES and summary["ended_at"]:
        _finished_runs[_run_key(summary["update_id"])] = summary
    return summary


def _brief(summary: dict) -> dict:
    """A run for the list view: everything except the per-table detail and error text."""
    return {k: v for k, v in summary.items() if k not in ("tables", "errors")}


def full_runs(limit: int = 10) -> tuple[str, list[dict]]:
    """The latest runs in full (per-table rows and data quality), newest first. Finished runs come from the cache."""
    client = get_workspace_client()
    pipeline_id = _bronze_pipeline_id()
    updates = client.pipelines.list_updates(pipeline_id=pipeline_id, max_results=limit).updates or []
    missing = [u for u in updates if _run_key(u.update_id) not in _finished_runs]
    fresh: dict[str, dict] = {}
    if missing:
        rows = _event_rows(pipeline_id, [u.update_id for u in missing])
        fresh = {u.update_id: _remember(_summarise_run(u, rows)) for u in missing}
    runs = [_finished_runs.get(_run_key(u.update_id)) or fresh[u.update_id] for u in updates]
    return pipeline_id, runs


def list_runs(limit: int = 10) -> dict:
    """The latest runs, newest first, each with its state, duration, row totals and error count."""
    pipeline_id, runs = full_runs(limit)
    return {"pipeline_id": pipeline_id, "runs": [_brief(r) for r in runs]}


def get_run(update_id: str) -> dict:
    """One run in full: per-table rows and data quality, plus error messages."""
    _uuid(update_id)
    if _run_key(update_id) in _finished_runs:
        return _finished_runs[_run_key(update_id)]
    pipeline_id = _bronze_pipeline_id()
    try:
        update = get_workspace_client().pipelines.get_update(pipeline_id, update_id).update
    except Exception as exc:
        raise ValueError(f"Run '{update_id}' was not found for this pipeline.") from exc
    return _remember(_summarise_run(update, _event_rows(pipeline_id, [update_id])))