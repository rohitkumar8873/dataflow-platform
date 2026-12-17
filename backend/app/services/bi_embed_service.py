"""Databricks AI/BI dashboards built on Gold, shown live in the app, on the showcase site and in the GitHub export.

How it works ("embedding for external users"):
- the owner publishes a dashboard in Databricks (with embedded credentials) and adds it here by its link or ID;
- a service principal (client ID + OAuth secret) is allowed to RUN it. The secret is kept in the Databricks
  secret scope, never in our tables, the browser or logs; only the client ID is stored in project_info;
- for every viewer the backend swaps the secret for a token that can only show that one published dashboard
  for one hour. The browser gets that token and nothing else, and @databricks/aibi-client draws the dashboard.
The dashboards read Gold when they are opened, so they show the data of the latest pipeline run.
Free on Databricks Free Edition: no Power BI, Qlik or other licence is involved.
"""
import json
import re
import time
from collections import deque

import requests

from app.core.config import get_settings
from app.services import databricks_service, github_service, project_info_service

KEY = "bi_dashboards"
SECRET = "bi_sp_secret"
MAX_DASHBOARDS = 20
TIMEOUT_SECONDS = 20
TOKEN_REUSE_SECONDS = 45 * 60  # tokens last 60 minutes; hand out a fresh one well before that
PUBLIC_PER_VISITOR_PER_MINUTE = 20
ID_RE = re.compile(r"^[0-9a-f]{32}$")
# A dashboard link: .../dashboardsv3/<id>[/published][/pages/<page>][?o=...]
LINK_RE = re.compile(r"/dashboardsv3/([0-9a-f]{32})(?:/published)?(?:/pages/([A-Za-z0-9_-]{1,64}))?")
PAGE_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
CLIENT_ID_RE = re.compile(r"^[0-9a-fA-F-]{20,64}$")  # a service principal's application ID (a UUID)
NOT_FOUND = "This dashboard isn't shared on the site."

_tokens: dict[str, tuple[float, str]] = {}  # host|dashboard|viewer -> (time, token)
_visitors: dict[str, deque] = {}  # visitor -> times of recent public token requests
_workspace_ids: dict[str, str] = {}  # host -> workspace id


class EmbedNotFound(Exception):
    pass


class EmbedLimited(Exception):
    pass


# ---------- stored list (project_info, per catalog) ----------
def _load() -> dict:
    try:
        stored = json.loads(project_info_service.get_raw(KEY) or "{}")
    except ValueError:
        stored = {}
    dashboards = [d for d in stored.get("dashboards") or [] if isinstance(d, dict) and ID_RE.match(str(d.get("id")))]
    return {"client_id": str(stored.get("client_id") or ""), "dashboards": dashboards}


def _store(data: dict) -> None:
    project_info_service.put_raw(KEY, json.dumps(data, ensure_ascii=False))


def _one_line(value, limit: int, label: str) -> str:
    text = " ".join(str(value or "").split())
    if len(text) > limit:
        raise ValueError(f"{label} can be at most {limit} characters.")
    return text


def parse_ref(ref: str) -> tuple[str, str]:
    """(dashboard id, page id or '') from a pasted dashboard link or a bare ID."""
    ref = (ref or "").strip()
    if ID_RE.match(ref.lower()):
        return ref.lower(), ""
    match = LINK_RE.search(ref)
    if not match:
        raise ValueError("Paste the dashboard's link (it contains /dashboardsv3/<id>) or its 32-character ID.")
    return match.group(1), match.group(2) or ""


def _gold_names() -> set[str]:
    from app.services import gold_service  # late import: gold_service imports a lot
    return {c["gold_name"].lower() for c in gold_service.list_configs()}


def _clean_tables(tables: list[str]) -> list[str]:
    names = []
    for raw in tables or []:
        name = str(raw or "").strip().lower()
        if name and name not in names:
            names.append(name)
    if names:
        known = _gold_names()
        unknown = [n for n in names if n not in known]
        if unknown:
            raise ValueError(f"Not a saved Gold table: {', '.join(unknown)}.")
    return names


def _published_title(dashboard_id: str) -> str:
    """The dashboard's name in Databricks. Fails with a clear message if it isn't there or isn't published."""
    lakeview = databricks_service.get_workspace_client().lakeview
    try:
        lakeview.get_published(dashboard_id)
    except Exception as exc:  # noqa: BLE001 - the SDK raises NotFound or PermissionDenied
        raise ValueError("Databricks has no published dashboard with that ID. Open it in Databricks, click "
                         "Publish (keep 'Embed credentials' on), then add it again.") from exc
    try:
        return lakeview.get(dashboard_id).display_name or ""
    except Exception:  # noqa: BLE001 - the title is only a default
        return ""


def _entry(d: dict) -> dict:
    return {"id": d["id"], "title": d.get("title") or "Dashboard", "description": d.get("description") or "",
            "page_id": d.get("page_id") or "", "gold_tables": list(d.get("gold_tables") or []),
            "on_site": bool(d.get("on_site")), "link": f"{_host()}/dashboardsv3/{d['id']}/published"}


def add(ref: str, title: str = "", description: str = "", gold_tables: list[str] | None = None,
        on_site: bool = True) -> dict:
    dashboard_id, page_id = parse_ref(ref)
    data = _load()
    if any(d["id"] == dashboard_id for d in data["dashboards"]):
        raise ValueError("That dashboard is already on the list.")
    if len(data["dashboards"]) >= MAX_DASHBOARDS:
        raise ValueError(f"Keep the list to {MAX_DASHBOARDS} dashboards.")
    found = _published_title(dashboard_id)
    data["dashboards"].append({
        "id": dashboard_id, "page_id": page_id,
        "title": _one_line(title, 80, "Title") or _one_line(found, 80, "Title") or "Dashboard",
        "description": _one_line(description, 300, "Description"),
        "gold_tables": _clean_tables(gold_tables or []), "on_site": bool(on_site)})
    _store(data)
    return status()


def update(dashboard_id: str, changes: dict) -> dict:
    data = _load()
    item = next((d for d in data["dashboards"] if d["id"] == dashboard_id), None)
    if item is None:
        raise ValueError("That dashboard isn't on the list.")
    if changes.get("title") is not None:
        item["title"] = _one_line(changes["title"], 80, "Title") or item["title"]
    if changes.get("description") is not None:
        item["description"] = _one_line(changes["description"], 300, "Description")
    if changes.get("gold_tables") is not None:
        item["gold_tables"] = _clean_tables(changes["gold_tables"])
    if changes.get("on_site") is not None:
        item["on_site"] = bool(changes["on_site"])
    if changes.get("page_id") is not None:
        page = str(changes["page_id"]).strip()
        if page and not PAGE_RE.match(page):
            raise ValueError("Page ID: letters, numbers, '-' or '_' only.")
        item["page_id"] = page
    _store(data)
    return status()


def remove(dashboard_id: str) -> dict:
    """Takes it off DataFlow's list only. The dashboard itself stays in Databricks."""
    data = _load()
    data["dashboards"] = [d for d in data["dashboards"] if d["id"] != dashboard_id]
    _store(data)
    return status()


def available() -> list[dict]:
    """The workspace's AI/BI dashboards, for the picker. Not every one is published."""
    out = []
    for d in databricks_service.get_workspace_client().lakeview.list():
        if d.dashboard_id and ID_RE.match(d.dashboard_id):
            out.append({"id": d.dashboard_id, "title": d.display_name or d.dashboard_id})
        if len(out) >= 200:
            break
    return out


# ---------- the service principal ----------
def _host() -> str:
    return databricks_service.current_host().rstrip("/")


def workspace_id() -> str:
    host = _host()
    if host not in _workspace_ids:
        _workspace_ids[host] = str(databricks_service.get_workspace_client().get_workspace_id())
    return _workspace_ids[host]


def status() -> dict:
    """For the app: the list, whether a service principal is connected (never its secret) and the workspace."""
    data = _load()
    connected = bool(data["client_id"] and github_service._get(SECRET))
    return {"connected": connected, "client_id": data["client_id"], "instance_url": _host(),
            "dashboards": [_entry(d) for d in data["dashboards"]], "max_dashboards": MAX_DASHBOARDS}


def _post_token(host: str, client_id: str, secret: str, form: dict) -> dict:
    try:
        response = requests.post(f"{host}/oidc/v1/token", params={"o": workspace_id()}, data=form,
                                 auth=(client_id, secret), timeout=TIMEOUT_SECONDS)
    except requests.RequestException as exc:
        raise ValueError("Couldn't reach Databricks for an embed token. Try again in a minute.") from exc
    if response.status_code in (400, 401, 403):
        raise ValueError("Databricks refused the service principal. Check its client ID and OAuth secret, and that "
                         "it has CAN RUN on the dashboard.")
    if response.status_code >= 300:
        raise ValueError(f"Databricks answered {response.status_code} to the embed token request.")
    return response.json()


def connect(client_id: str, secret: str) -> dict:
    client_id = (client_id or "").strip()
    secret = (secret or "").strip()
    if not CLIENT_ID_RE.match(client_id):
        raise ValueError("Client ID is the service principal's Application ID, e.g. 1b2c3d4e-....")
    if not 10 <= len(secret) <= 500:
        raise ValueError("That doesn't look like an OAuth secret.")
    _post_token(_host(), client_id, secret, {"grant_type": "client_credentials", "scope": "dashboards"})  # checks it
    github_service._put(SECRET, secret)
    data = _load()
    data["client_id"] = client_id
    _store(data)
    _tokens.clear()
    return status()


def disconnect() -> dict:
    github_service._delete(SECRET)
    data = _load()
    data["client_id"] = ""
    _store(data)
    _tokens.clear()
    return status()


def _viewer_token(dashboard_id: str, viewer: str) -> str:
    """The three calls from the Databricks docs: service principal token -> tokeninfo -> viewer-scoped token."""
    data = _load()
    secret = github_service._get(SECRET)
    if not data["client_id"] or not secret:
        raise ValueError("Connect a service principal first (BI dashboards → Service principal).")
    host = _host()
    first = _post_token(host, data["client_id"], secret, {"grant_type": "client_credentials", "scope": "dashboards"})
    try:
        info = requests.get(
            f"{host}/api/2.0/lakeview/dashboards/{dashboard_id}/published/tokeninfo",
            params={"o": workspace_id(), "external_viewer_id": viewer, "external_value": viewer},
            headers={"Authorization": f"Bearer {first['access_token']}"}, timeout=TIMEOUT_SECONDS)
    except requests.RequestException as exc:
        raise ValueError("Couldn't reach Databricks for an embed token. Try again in a minute.") from exc
    if info.status_code >= 300:
        raise ValueError("Databricks couldn't open that published dashboard for embedding. Give the service "
                         "principal CAN RUN on it (Share), and publish it again.")
    params = info.json()
    details = params.pop("authorization_details", None)
    form = {"grant_type": "client_credentials", **{k: str(v) for k, v in params.items()}}
    if details is not None:
        form["authorization_details"] = json.dumps(details)
    return _post_token(host, data["client_id"], secret, form)["access_token"]


def embed(dashboard_id: str, viewer: str, now: float | None = None) -> dict:
    """What the browser needs to draw one dashboard. The token can only show this published dashboard."""
    if not ID_RE.match(dashboard_id or ""):
        raise EmbedNotFound("Unknown dashboard.")
    item = next((d for d in _load()["dashboards"] if d["id"] == dashboard_id), None)
    if item is None:
        raise EmbedNotFound("That dashboard isn't on the list.")
    now = time.time() if now is None else now
    host = _host()
    key = f"{host}|{dashboard_id}|{viewer}"
    cached = _tokens.get(key)
    if not cached or now - cached[0] > TOKEN_REUSE_SECONDS:
        cached = (now, _viewer_token(dashboard_id, viewer))
        _tokens[key] = cached
    return {"instance_url": host, "workspace_id": workspace_id(), "dashboard_id": dashboard_id,
            "page_id": item.get("page_id") or "", "token": cached[1],
            "expires_in": max(60, int(TOKEN_REUSE_SECONDS - (now - cached[0])))}


# ---------- the public showcase site ----------
def site_config() -> list[dict]:
    """Dashboards shown on the site: ticked 'on site', and only when a service principal is connected."""
    data = _load()
    if not data["client_id"] or not github_service._get(SECRET):
        return []
    return [{"id": d["id"], "title": d.get("title") or "Dashboard", "description": d.get("description") or "",
             "gold_tables": list(d.get("gold_tables") or [])} for d in data["dashboards"] if d.get("on_site")]


def public_embed(dashboard_id: str, visitor: str, now: float | None = None) -> dict:
    """A site visitor's token: only for dashboards ticked 'on site', with a per-visitor limit."""
    now = time.time() if now is None else now
    if not ID_RE.match(dashboard_id or "") or not any(d["id"] == dashboard_id for d in site_config()):
        raise EmbedNotFound(NOT_FOUND)
    times = _visitors.setdefault(visitor, deque())
    while times and now - times[0] > 60:
        times.popleft()
    if len(times) >= PUBLIC_PER_VISITOR_PER_MINUTE:
        raise EmbedLimited("Too many requests. Wait a minute and reload.")
    times.append(now)
    # one shared viewer id: no visitor details go to Databricks audit logs
    return embed(dashboard_id, "showcase-visitor", now)


def export_markdown(site_url: str = "") -> str:
    """dashboards/README.md for the GitHub export: what each dashboard shows and where to see it live."""
    data = _load()
    if not data["dashboards"]:
        return ""
    lines = ["# Databricks AI/BI dashboards", "",
             "Built in Databricks on the Gold tables of this project and embedded live in the DataFlow app"
             + (f" and on the [showcase site]({site_url})." if site_url else "."),
             "They read Gold when opened, so they always show the latest scheduled pipeline run.", ""]
    for d in data["dashboards"]:
        lines.append(f"## {d.get('title') or 'Dashboard'}")
        lines.append("")
        if d.get("description"):
            lines += [d["description"], ""]
        if d.get("gold_tables"):
            lines += ["Gold tables: " + ", ".join(f"`{t}`" for t in d["gold_tables"]), ""]
        lines += [f"- Dashboard ID: `{d['id']}`",
                  "- Live: " + ("on the showcase site" if d.get("on_site") else "in the DataFlow app"), ""]
    return "\n".join(lines)
