"""Live dashboards on the showcase website: charts that show the newest Gold data after every pipeline run.

The deployed site is a static page, so it fetches the numbers from this API when a visitor opens it, and again
every few minutes while the page stays open. Deploy once; after that every scheduled run shows up by itself.
- Its own random token, like the question box: only its SHA-256 hash is in project_info, the token itself is in
  the secret scope (so the site can be built again). It reads the picked dashboards and nothing else, never
  expires, and the owner can turn it off or replace it at any time.
- Chart data is cached per pipeline run. At most once a minute the API asks Databricks (REST, no SQL warehouse)
  which pipeline run finished last, and runs the chart queries again only when a newer run has finished.
  So visitors wake the warehouse once per scheduled run, not once per visit.
- Only the saved chart queries of the picked dashboards (the same checked SQL as the Dashboard page).
  Visitors never see SQL, other tables, the workspace or any credential.
"""
import hashlib
import hmac
import json
import secrets
import threading
import time
from datetime import datetime, timezone

from app.core.config import get_settings
from app.services import dashboard_service, github_service, pipeline_service, project_info_service, share_service
from app.services.databricks_service import get_workspace_client

KEY = "showcase_live"
SECRET = "live_token"
MAX_DASHBOARDS = 6
REFRESH_MINUTES = (5, 15, 30, 60)
CHECK_SECONDS = 60  # how often a visit may ask Databricks whether a new run has finished
FALLBACK_SECONDS = 900  # no finished run to go by: run the chart queries again at most every 15 minutes
RUNS_TO_SCAN = 10
NOT_FOUND = "Live dashboards are switched off on this site."

_config_cache: dict[str, tuple[float, dict]] = {}  # catalog -> (time, stored settings)
_data_cache: dict[str, dict] = {}  # catalog -> {checked, built, version, dashboards, result}
_lock = threading.Lock()  # one rebuild at a time, so a busy minute never runs the same queries twice


class LiveNotFound(Exception):
    """A wrong, replaced or switched-off token. One message for every reason, so a token can't be probed."""


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _catalog() -> str:
    return get_settings().databricks_catalog


def _load() -> dict:
    try:
        stored = json.loads(project_info_service.get_raw(KEY) or "{}")
    except ValueError:
        stored = {}
    minutes = int(stored.get("refresh_minutes") or 15)
    return {"enabled": bool(stored.get("enabled")), "token_hash": str(stored.get("token_hash") or ""),
            "dashboards": [str(d) for d in stored.get("dashboards") or []],
            "refresh_minutes": minutes if minutes in REFRESH_MINUTES else 15}


def _store(data: dict) -> None:
    project_info_service.put_raw(KEY, json.dumps(data))
    _config_cache.pop(_catalog(), None)
    _data_cache.pop(_catalog(), None)  # new picks show on the next visit, not after the cache minute


def _iso_ms(ms) -> str | None:
    return datetime.fromtimestamp(ms / 1000, timezone.utc).isoformat() if ms else None


def latest_run() -> dict | None:
    """The newest pipeline run that completed (validate-only runs write no data, so they don't count).
    Pipelines REST API only: no SQL warehouse is started. None when there is no pipeline or no such run."""
    pipeline_id = pipeline_service.existing_pipeline_id()
    if not pipeline_id:
        return None
    updates = get_workspace_client().pipelines.list_updates(pipeline_id=pipeline_id, max_results=RUNS_TO_SCAN).updates or []
    for update in updates:  # newest first
        state = update.state.value if update.state else ""
        if state == "COMPLETED" and not update.validate_only:
            return {"run_id": update.update_id, "started_at": _iso_ms(update.creation_time),
                    "trigger": update.cause.value if update.cause else None}
    return None


# ---------- settings (logged in, Showcase page) ----------
def settings() -> dict:
    """For the Showcase page: on or off, the picked dashboards, how often the site checks. Never the token."""
    data = _load()
    try:
        available = [d["dashboard_name"] for d in dashboard_service.list_dashboards()]
    except Exception:  # noqa: BLE001 - no dashboards table yet
        available = []
    try:
        run = latest_run()
    except Exception:  # noqa: BLE001 - only a hint on the page
        run = None
    return {"enabled": data["enabled"], "dashboards": data["dashboards"], "refresh_minutes": data["refresh_minutes"],
            "available": available, "latest_run": run,
            "limits": {"max_dashboards": MAX_DASHBOARDS, "refresh_minutes": list(REFRESH_MINUTES)}}


def enable(dashboards: list[str], refresh_minutes: int) -> dict:
    names = list(dict.fromkeys(d.strip().lower() for d in dashboards if d.strip()))  # keeps the picked order
    if not names:
        raise ValueError("Pick at least one dashboard to show live.")
    if len(names) > MAX_DASHBOARDS:
        raise ValueError(f"Show at most {MAX_DASHBOARDS} dashboards live.")
    if refresh_minutes not in REFRESH_MINUTES:
        raise ValueError(f"The site can check every {', '.join(map(str, REFRESH_MINUTES))} minutes.")
    saved = {d["dashboard_name"] for d in dashboard_service.list_dashboards()}
    missing = [n for n in names if n not in saved]
    if missing:
        raise ValueError(f"No saved dashboard named: {', '.join(missing)}.")
    data = _load()
    if not data["token_hash"] or not github_service._get(SECRET):
        token = secrets.token_urlsafe(24)
        github_service._put(SECRET, token)
        data["token_hash"] = _hash(token)
    data.update(enabled=True, dashboards=names, refresh_minutes=refresh_minutes)
    _store(data)
    return settings()


def rotate() -> dict:
    """A new token: the live charts on the deployed site stop until the site is deployed again."""
    data = _load()
    if not data["enabled"]:
        raise ValueError("Turn live dashboards on first.")
    token = secrets.token_urlsafe(24)
    github_service._put(SECRET, token)
    data["token_hash"] = _hash(token)
    _store(data)
    return settings()


def disable() -> dict:
    data = _load()
    data.update(enabled=False, token_hash="")
    _store(data)
    github_service._delete(SECRET)
    return settings()


def site_config() -> dict | None:
    """What the site page needs to show live dashboards, or None when they are off."""
    data = _load()
    token = github_service._get(SECRET) if data["enabled"] else None
    if not token or not hmac.compare_digest(_hash(token), data["token_hash"]):
        return None
    return {"token": token, "catalog": _catalog(), "dashboards": data["dashboards"],
            "refresh_seconds": data["refresh_minutes"] * 60}


# ---------- the public read (no login) ----------
def _config(now: float) -> dict:
    hit = _config_cache.get(_catalog())
    if hit and now - hit[0] < 60:
        return hit[1]
    data = _load()
    _config_cache[_catalog()] = (now, data)
    return data


def _plain(value):
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    try:
        return float(value)  # Decimal from the warehouse
    except (TypeError, ValueError):
        return str(value)


def _chart(chart: dict) -> dict:
    out = share_service._public_chart(chart)  # same checked query and error text as a shared link
    out.pop("table", None)  # the site needs the numbers, not table names
    if out.get("rows") is not None:
        out["rows"] = [{k: _plain(v) for k, v in row.items()} for row in out["rows"]]
    return out


def _build(names: list[str], run: dict | None, refresh_minutes: int) -> dict:
    boards = []
    for name in names:
        try:
            dashboard = dashboard_service.get_dashboard(name)
        except ValueError:
            continue  # deleted since it was picked
        boards.append({"name": dashboard["dashboard_name"], "charts": [_chart(c) for c in dashboard.get("charts", [])]})
    return {"dashboards": boards, "run": run, "loaded_at": datetime.now(timezone.utc).isoformat(),
            "refresh_seconds": refresh_minutes * 60}


def public_data(token: str, now: float | None = None) -> dict:
    now = time.monotonic() if now is None else now
    data = _config(now)
    if not data["enabled"] or not data["token_hash"] or not hmac.compare_digest(_hash(token or ""), data["token_hash"]):
        raise LiveNotFound(NOT_FOUND)
    catalog = _catalog()
    with _lock:
        entry = _data_cache.get(catalog)
        same = bool(entry) and entry["dashboards"] == data["dashboards"]
        if same and now - entry["checked"] < CHECK_SECONDS:
            return entry["result"]
        try:
            run = latest_run()
        except Exception:  # noqa: BLE001 - Databricks busy: fall back to the time-based refresh
            run = None
        version = run["run_id"] if run else None
        if same and ((version and entry["version"] == version) or (not version and now - entry["built"] < FALLBACK_SECONDS)):
            entry["checked"] = now
            return entry["result"]
        result = _build(data["dashboards"], run, data["refresh_minutes"])
        _data_cache[catalog] = {"checked": now, "built": now, "version": version,
                                "dashboards": list(data["dashboards"]), "result": result}
        return result
