"""Data quality history: how each Silver check did across the latest pipeline runs.

Built on the run summaries that Pipeline Monitoring already reads from the event log (and caches), so it
costs no extra warehouse time for runs that were already looked at. The check's action (warn, drop,
quarantine) comes from the saved Silver rules when they can be read.
"""
from app.services import monitoring_service, silver_service

MAX_RUNS = 25


def _short(table: str) -> str:
    return table.rsplit(".", 1)[-1]


def _actions() -> dict[tuple[str, str], str]:
    """(source, check name) -> action from the saved Silver rules. Empty when they can't be read."""
    try:
        configs = silver_service.list_configs()
    except Exception:  # noqa: BLE001 - the history still works without actions
        return {}
    return {
        (c["source_name"], e.get("name")): e.get("action", "warn")
        for c in configs for e in (c.get("config") or {}).get("expectations") or []
    }


def _pct(failed: int, passed: int) -> float | None:
    total = failed + passed
    return round(100 * failed / total, 2) if total else None


def build_history(runs: list[dict], actions: dict[tuple[str, str], str] | None = None) -> dict:
    """runs: full run summaries, newest first (as monitoring returns them). Pure, so it is easy to test."""
    actions = actions or {}
    ordered = [r for r in reversed(runs) if r.get("tables") is not None]  # oldest first, left to right on a chart
    run_list = [{"update_id": r["update_id"], "started_at": r.get("started_at"), "state": r.get("state"),
                 "warned_records": 0, "dropped_records": 0, "failed_records": 0, "passed_records": 0}
                for r in ordered]

    checks: dict[tuple[str, str], dict] = {}
    for i, run in enumerate(ordered):
        for table in run["tables"]:
            if table.get("is_quarantine"):
                continue
            run_list[i]["warned_records"] += table.get("warned_records") or 0
            run_list[i]["dropped_records"] += table.get("dropped_records") or 0
            source = _short(table["table"])
            for exp in table.get("expectations") or []:
                key = (source, exp["name"])
                item = checks.setdefault(key, {
                    "table": source, "full_table": table["table"], "check": exp["name"],
                    "action": actions.get(key), "series": [None] * len(ordered),
                })
                failed, passed = exp.get("failed_records") or 0, exp.get("passed_records") or 0
                item["series"][i] = {"failed": failed, "passed": passed, "failed_pct": _pct(failed, passed)}
                run_list[i]["failed_records"] += failed
                run_list[i]["passed_records"] += passed

    result = []
    for item in checks.values():
        points = [p for p in item["series"] if p]
        latest = item["series"][-1] if item["series"] else None
        earlier = [p for p in item["series"][:-1] if p]
        previous = earlier[-1] if earlier else None
        if latest and previous:
            change = latest["failed"] - previous["failed"]
            trend = "up" if change > 0 else "down" if change < 0 else "same"
        else:
            change, trend = None, "new" if latest and not previous else "absent"
        total_failed = sum(p["failed"] for p in points)
        total_passed = sum(p["passed"] for p in points)
        result.append({
            **item,
            "runs_seen": len(points),
            "latest_failed": latest["failed"] if latest else None,
            "latest_failed_pct": latest["failed_pct"] if latest else None,
            "change": change,
            "trend": trend,
            "total_failed": total_failed,
            "pass_rate": round(100 - _pct(total_failed, total_passed), 2) if total_failed + total_passed else None,
            "failing_runs": sum(1 for p in points if p["failed"]),
        })
    result.sort(key=lambda c: (-(c["latest_failed"] or 0), -c["total_failed"], c["table"], c["check"]))

    last = run_list[-1] if run_list else None
    prev = run_list[-2] if len(run_list) > 1 else None
    checked = (last["failed_records"] + last["passed_records"]) if last else 0
    return {
        "runs": run_list,
        "checks": result,
        "summary": {
            "runs": len(run_list),
            "checks": len(result),
            "failing_now": sum(1 for c in result if c["latest_failed"]),
            "latest_failed": last["failed_records"] if last else None,
            "previous_failed": prev["failed_records"] if prev else None,
            "latest_pass_rate": round(100 * last["passed_records"] / checked, 2) if checked else None,
        },
    }


def quality_history(limit: int = 10) -> dict:
    limit = max(1, min(int(limit), MAX_RUNS))
    pipeline_id, runs = monitoring_service.full_runs(limit)
    return {"pipeline_id": pipeline_id, **build_history(runs, _actions())}
