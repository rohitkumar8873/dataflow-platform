""""Ask the data" on the showcase website: visitors type a question, get an answer drawn as a chart.

The site is public, so this is locked down on purpose:
- its own random token (only its SHA-256 hash is in project_info; the token itself is in the secret scope,
  so the site can be built again). It can do nothing but ask questions, and the owner can revoke it any time;
- only the Gold tables the owner picked: the model sees nothing else, and the SQL may read nothing else;
- the same read-only SQL check, row limit and time limit as the in-app assistant;
- a per-visitor limit and a daily limit for the whole site, because every question uses the model and the warehouse.
The limits are counted in memory: a server restart starts them again.
"""
import hashlib
import hmac
import json
import re
import secrets
import time
from collections import deque
from datetime import datetime, timezone

from app.core.config import get_settings
from app.services import ai_service, dashboard_service, github_service, project_info_service

KEY = "showcase_ask"
SECRET = "ask_token"
MAX_TABLES = 20
MAX_ROWS = 100
DAILY_LIMITS = (10, 500)
PER_VISITOR_PER_MINUTE = 4
PER_VISITOR_PER_DAY = 30
NOT_FOUND = "This question box is switched off."
_DATE = re.compile(r"^\d{4}-\d{2}(-\d{2})?")

_config_cache: dict[str, tuple[float, dict]] = {}  # catalog -> (time, stored settings)
_visitors: dict[str, deque] = {}  # catalog|visitor -> times of recent questions
_daily: dict[str, int] = {}  # catalog|date -> questions today


class AskNotFound(Exception):
    pass


class AskLimited(Exception):
    pass


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _load() -> dict:
    try:
        stored = json.loads(project_info_service.get_raw(KEY) or "{}")
    except ValueError:
        stored = {}
    return {"enabled": bool(stored.get("enabled")), "token_hash": str(stored.get("token_hash") or ""),
            "tables": [str(t) for t in stored.get("tables") or []],
            "daily_limit": int(stored.get("daily_limit") or 100)}


def _store(data: dict) -> None:
    project_info_service.put_raw(KEY, json.dumps(data))
    _config_cache.pop(get_settings().databricks_catalog, None)


def _today() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def settings() -> dict:
    """For the Showcase page: on or off, the shared tables, the limit and today's count. Never the token."""
    data = _load()
    catalog = get_settings().databricks_catalog
    return {"enabled": data["enabled"], "tables": data["tables"], "daily_limit": data["daily_limit"],
            "used_today": _daily.get(f"{catalog}|{_today()}", 0),
            "available": [t["name"] for t in dashboard_service.gold_tables()],
            "limits": {"daily": list(DAILY_LIMITS), "per_visitor_per_minute": PER_VISITOR_PER_MINUTE,
                       "per_visitor_per_day": PER_VISITOR_PER_DAY, "max_rows": MAX_ROWS}}


def enable(tables: list[str], daily_limit: int) -> dict:
    names = sorted({t.strip().lower() for t in tables if t.strip()})
    if not names:
        raise ValueError("Pick at least one Gold table to share.")
    if len(names) > MAX_TABLES:
        raise ValueError(f"Share at most {MAX_TABLES} tables.")
    built = {t["name"] for t in dashboard_service.gold_tables()}
    missing = [n for n in names if n not in built]
    if missing:
        raise ValueError(f"Not a built Gold table: {', '.join(missing)}.")
    if not DAILY_LIMITS[0] <= int(daily_limit) <= DAILY_LIMITS[1]:
        raise ValueError(f"The daily limit must be between {DAILY_LIMITS[0]} and {DAILY_LIMITS[1]} questions.")
    data = _load()
    if not data["token_hash"] or not github_service._get(SECRET):
        token = secrets.token_urlsafe(24)
        github_service._put(SECRET, token)
        data["token_hash"] = _hash(token)
    data.update(enabled=True, tables=names, daily_limit=int(daily_limit))
    _store(data)
    return settings()


def rotate() -> dict:
    """A new token: the question box on the deployed site stops working until the site is deployed again."""
    data = _load()
    if not data["enabled"]:
        raise ValueError("Turn the question box on first.")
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
    """What the site page needs to show the question box, or None when it is off."""
    data = _load()
    token = github_service._get(SECRET) if data["enabled"] else None
    if not token or not hmac.compare_digest(_hash(token), data["token_hash"]):
        return None
    return {"token": token, "catalog": get_settings().databricks_catalog, "tables": data["tables"],
            "examples": examples(data["tables"])}


def examples(tables: list[str]) -> list[str]:
    """A few starter questions for visitors, from the shared tables' columns (no model call)."""
    out = []
    for table in dashboard_service.gold_tables():
        if table["name"] not in tables:
            continue
        cols = [c for c in table["columns"] if not c["name"].startswith("_")]
        dims = [c for c in cols if not c["numeric"]]
        nums = [c["name"] for c in cols if c["numeric"]]
        if dims and nums:
            dim = dims[0]
            when = str(dim.get("type", "")).lower().startswith(("date", "timestamp"))
            out.append(f"{nums[0].capitalize()} by {dim['name']} over time in {table['name']}" if when
                       else f"Top 5 {dim['name']} by {nums[0]} in {table['name']}")
        if nums:
            out.append(f"Total {nums[-1]} in {table['name']}")
    return out[:4]


# ---------- the public question ----------
def _config(now: float) -> dict:
    catalog = get_settings().databricks_catalog
    hit = _config_cache.get(catalog)
    if hit and now - hit[0] < 60:
        return hit[1]
    data = _load()
    _config_cache[catalog] = (now, data)
    return data


def _count(catalog: str, visitor: str, limit: int, now: float) -> None:
    times = _visitors.setdefault(f"{catalog}|{visitor}", deque())
    while times and now - times[0] > 86400:
        times.popleft()
    if sum(1 for t in times if now - t < 60) >= PER_VISITOR_PER_MINUTE:
        raise AskLimited("Too many questions in a minute. Wait a moment and try again.")
    if len(times) >= PER_VISITOR_PER_DAY:
        raise AskLimited("You've reached today's question limit. Try again tomorrow.")
    day = f"{catalog}|{_today()}"
    if _daily.get(day, 0) >= limit:
        raise AskLimited("This site has reached today's question limit. Try again tomorrow.")
    times.append(now)
    _daily[day] = _daily.get(day, 0) + 1


def _number(value) -> bool:
    if isinstance(value, bool) or value is None:
        return False
    try:
        float(value)
        return not isinstance(value, str)
    except (TypeError, ValueError):
        return False


def chart_for(columns: list[str], rows: list[dict]) -> dict:
    """Pick how to draw the answer: one number, a line over time, bars, or a table."""
    if not rows:
        return {"type": "table"}
    numeric = [c for c in columns if any(_number(r.get(c)) for r in rows)
               and all(r.get(c) is None or _number(r.get(c)) for r in rows)]
    labels = [c for c in columns if c not in numeric]
    if len(rows) == 1 and len(numeric) == 1 and not labels:
        return {"type": "kpi", "value": numeric[0]}
    if not numeric or not labels:
        return {"type": "table"}
    label, value = labels[0], numeric[0]
    if all(_DATE.match(str(r.get(label) or "")) for r in rows):
        return {"type": "line", "label": label, "value": value}
    if len(rows) <= 30:
        return {"type": "bar", "label": label, "value": value}
    return {"type": "table"}


def _plain(value):
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    return float(value) if _number(value) else str(value)


def ask(token: str, question: str, visitor: str, now: float | None = None) -> dict:
    now = time.time() if now is None else now
    data = _config(now)
    if not data["enabled"] or not data["token_hash"] or not hmac.compare_digest(_hash(token or ""), data["token_hash"]):
        raise AskNotFound(NOT_FOUND)
    question = " ".join((question or "").split())
    if not 3 <= len(question) <= 300:
        raise ValueError("Ask a question of 3 to 300 characters.")
    _count(get_settings().databricks_catalog, visitor, data["daily_limit"], now)
    result = ai_service.ask_gold(question, data["tables"], MAX_ROWS)
    rows = [{c: _plain(r.get(c)) for c in result["columns"]} for r in result["rows"]]
    return {"question": question, "sql": result["sql"], "columns": result["columns"], "rows": rows,
            "chart": chart_for(result["columns"], rows)}
