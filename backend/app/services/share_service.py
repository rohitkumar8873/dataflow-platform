"""Read-only dashboard links that anyone can open without logging in.

A link carries a random token (secrets.token_urlsafe, 192 bits). Only its SHA-256 hash is stored, in
<catalog>.<metadata>.dashboard_shares, so the table never holds a working link: the link is shown once, when it is
made. Every link has an end date (1, 7 or 30 days) and can be revoked at any time. A shared page only re-runs the
dashboard's saved chart queries on Gold (the same checked SQL as the Dashboard page); it never sees the SQL,
other tables, the workspace or any credential. Answers are cached for a minute, so a busy link costs little.
Links work only on the app's own workspace: a connected user's workspace is not kept after their session.
"""
import hashlib
import secrets
import time
from datetime import datetime, timedelta, timezone

from app.core.config import get_settings
from app.core.workspace import current_workspace
from app.schemas.dashboard import ChartSpec
from app.services import dashboard_service, databricks_service
from app.services.databricks_service import quote_identifier

SHARE_DAYS = (1, 7, 30)
CACHE_SECONDS = 60
CACHE_MAX = 100
NOT_FOUND = "This link does not exist, has expired or was revoked."
_cache: dict[str, tuple[float, dict]] = {}


class ShareNotFound(Exception):
    """A link that does not work. One message for every reason, so a link can't be probed."""


def shares_table() -> str:
    s = get_settings()
    return ".".join(quote_identifier(p) for p in (s.databricks_catalog, s.databricks_metadata_schema, "dashboard_shares"))


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _ensure_table() -> None:
    databricks_service.execute_statement(
        f"""CREATE TABLE IF NOT EXISTS {shares_table()} (
              share_id STRING, token_hash STRING, dashboard_name STRING,
              created_at TIMESTAMP, expires_at TIMESTAMP)"""
    )


def _check_allowed() -> None:
    if not get_settings().allow_sharing:
        raise ValueError("Sharing is switched off on this server (ALLOW_SHARING=false).")
    if current_workspace() is not None:
        raise ValueError("Links can be made only on the app's own workspace, not on a connected one.")


def _iso(value) -> str | None:
    return value.isoformat() if hasattr(value, "isoformat") else value


def create_share(dashboard_name: str, days: int, now: datetime | None = None) -> dict:
    _check_allowed()
    if days not in SHARE_DAYS:
        raise ValueError(f"A link can last {', '.join(map(str, SHARE_DAYS))} days.")
    dashboard = dashboard_service.get_dashboard(dashboard_name)  # must exist
    _ensure_table()
    token = secrets.token_urlsafe(24)
    token_hash = _hash(token)
    now = now or datetime.now(timezone.utc)
    expires = now + timedelta(days=days)
    record = {"share_id": token_hash[:12], "token_hash": token_hash, "dashboard_name": dashboard["dashboard_name"],
              "created_at": now.replace(tzinfo=None), "expires_at": expires.replace(tzinfo=None)}
    databricks_service.execute_statement(
        f"""INSERT INTO {shares_table()} (share_id, token_hash, dashboard_name, created_at, expires_at)
            VALUES (:share_id, :token_hash, :dashboard_name, :created_at, :expires_at)""",
        record,
    )
    return {"share_id": record["share_id"], "dashboard_name": record["dashboard_name"], "token": token,
            "catalog": get_settings().databricks_catalog, "created_at": now.isoformat(), "expires_at": expires.isoformat()}


def list_shares(dashboard_name: str) -> list[dict]:
    """Links of one dashboard that still work, newest first. Tokens are never returned."""
    _ensure_table()
    rows = databricks_service.query_rows(
        f"""SELECT share_id, dashboard_name, created_at, expires_at FROM {shares_table()}
            WHERE dashboard_name = :name AND expires_at > current_timestamp() ORDER BY created_at DESC""",
        {"name": dashboard_name.lower()},
    )
    return [{**r, "created_at": _iso(r["created_at"]), "expires_at": _iso(r["expires_at"])} for r in rows]


def revoke_share(dashboard_name: str, share_id: str) -> dict:
    if not (len(share_id) == 12 and all(c in "0123456789abcdef" for c in share_id)):
        raise ValueError("Unknown link.")
    _ensure_table()
    databricks_service.execute_statement(
        f"DELETE FROM {shares_table()} WHERE share_id = :share_id AND dashboard_name = :name",
        {"share_id": share_id, "name": dashboard_name.lower()},
    )
    _cache.clear()  # a revoked link stops working at once, not after the cache minute
    return {"revoked": share_id}


def revoke_all(dashboard_name: str) -> None:
    """Used when a dashboard is deleted, so its links go with it."""
    try:
        databricks_service.execute_statement(
            f"DELETE FROM {shares_table()} WHERE dashboard_name = :name", {"name": dashboard_name.lower()})
    except Exception:  # noqa: BLE001 - no table yet means no links
        pass
    _cache.clear()


def _public_chart(chart: dict) -> dict:
    spec = ChartSpec(**{k: chart[k] for k in ChartSpec.model_fields if k in chart})
    out = spec.model_dump()
    try:
        out["rows"] = dashboard_service.chart_data(spec)["rows"]  # the SQL stays on the server
    except Exception:  # noqa: BLE001 - one broken chart must not hide the others
        out["rows"], out["error"] = None, "This chart could not be loaded."
    return out


def public_dashboard(token: str, now: float | None = None) -> dict:
    if not get_settings().allow_sharing or not 20 <= len(token) <= 64:
        raise ShareNotFound(NOT_FOUND)
    token_hash = _hash(token)
    now = now if now is not None else time.monotonic()
    hit = _cache.get(token_hash)
    if hit and hit[0] > now:
        return hit[1]
    try:
        rows = databricks_service.query_rows(
            f"""SELECT dashboard_name, expires_at FROM {shares_table()}
                WHERE token_hash = :token_hash AND expires_at > current_timestamp()""",
            {"token_hash": token_hash},
        )
    except Exception as exc:  # noqa: BLE001 - e.g. no shares table in this catalog
        raise ShareNotFound(NOT_FOUND) from exc
    if not rows:
        raise ShareNotFound(NOT_FOUND)
    try:
        dashboard = dashboard_service.get_dashboard(rows[0]["dashboard_name"])
    except ValueError as exc:
        raise ShareNotFound(NOT_FOUND) from exc
    result = {
        "dashboard_name": dashboard["dashboard_name"],
        "expires_at": _iso(rows[0]["expires_at"]),
        "loaded_at": datetime.now(timezone.utc).isoformat(),
        "charts": [_public_chart(c) for c in dashboard.get("charts", [])],
    }
    if len(_cache) >= CACHE_MAX:
        _cache.clear()
    _cache[token_hash] = (now + CACHE_SECONDS, result)
    return result
