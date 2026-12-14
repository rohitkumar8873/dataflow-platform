"""Which Databricks workspace a request uses.

Admin and guest requests use the server's own workspace (DATABRICKS_* settings).
A user who connected their own workspace carries it inside their session token, encrypted with a key
derived from AUTH_SECRET (Fernet = AES + HMAC). It is never written to disk or a database, and it
expires with the session. Each request runs in its own context, so workspaces never mix.
"""
import base64
import hashlib
import json
import re
from contextvars import ContextVar
from dataclasses import dataclass

from cryptography.fernet import Fernet, InvalidToken

# Only real Databricks workspace hosts: stops the backend from being pointed at any other server (SSRF)
HOST_RE = re.compile(
    r"^(?:https://)?([a-z0-9][a-z0-9.-]*\.(?:cloud\.databricks\.com|azuredatabricks\.net|gcp\.databricks\.com))/?$",
    re.I,
)
WAREHOUSE_RE = re.compile(r"^[A-Za-z0-9]{8,40}$")


@dataclass(frozen=True)
class Workspace:
    host: str  # https://dbc-xxxx.cloud.databricks.com
    token: str
    warehouse_id: str
    http_path: str = ""

    @property
    def server_hostname(self) -> str:
        return self.host.removeprefix("https://").removeprefix("http://").rstrip("/")

    @property
    def sql_http_path(self) -> str:
        return self.http_path or f"/sql/1.0/warehouses/{self.warehouse_id}"

    @property
    def cache_key(self) -> str:
        """Short id for per-workspace caches. A hash, so the token never appears in it."""
        return hashlib.sha256(f"{self.host}|{self.warehouse_id}|{self.token}".encode()).hexdigest()[:16]

    def __repr__(self) -> str:  # never print the token in logs or tracebacks
        return f"Workspace(host={self.host!r}, warehouse_id={self.warehouse_id!r})"


def normalize(host: str, token: str, warehouse_id: str) -> Workspace:
    """Checks what a user typed and returns a Workspace, or raises ValueError with a friendly message."""
    match = HOST_RE.match((host or "").strip())
    if not match:
        raise ValueError("Host must be your Databricks workspace URL, e.g. https://dbc-1234abcd-5678.cloud.databricks.com")
    token = (token or "").strip()
    if not 20 <= len(token) <= 500:
        raise ValueError("That doesn't look like a Databricks access token.")
    warehouse_id = (warehouse_id or "").strip()
    if not WAREHOUSE_RE.fullmatch(warehouse_id):
        raise ValueError("Warehouse ID should look like 1a2b3c4d5e6f7a8b (SQL Warehouses → your warehouse → Connection details).")
    return Workspace(host=f"https://{match.group(1).lower()}", token=token, warehouse_id=warehouse_id)


# ---------- Encryption (session-only storage inside the signed token) ----------
def _fernet(secret: str) -> Fernet:
    key = hashlib.sha256(b"dataflow-workspace:" + secret.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def seal(ws: Workspace, secret: str) -> str:
    data = json.dumps({"h": ws.host, "t": ws.token, "w": ws.warehouse_id}).encode()
    return _fernet(secret).encrypt(data).decode()


def unseal(blob: str, secret: str) -> Workspace | None:
    try:
        data = json.loads(_fernet(secret).decrypt((blob or "").encode()))
        return Workspace(host=data["h"], token=data["t"], warehouse_id=data["w"])
    except (InvalidToken, ValueError, KeyError, TypeError):
        return None


# ---------- The workspace of the current request ----------
_current: ContextVar[Workspace | None] = ContextVar("dataflow_workspace", default=None)


def use_workspace(ws: Workspace | None) -> None:
    _current.set(ws)


def current_workspace() -> Workspace | None:
    return _current.get()
