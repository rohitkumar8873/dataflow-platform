"""Login for the deployed app: admin password, optional read-only guests, optional "connect your own Databricks".

The password and the signing secret live only in backend environment variables (Render), never in React.
If APP_PASSWORD is empty (local development), login is switched off and every request is allowed.
Tokens are signed with HMAC-SHA256, so the backend can check them without storing anything.
Roles:
  admin  password login, works on the server's workspace
  guest  read-only, server's workspace, only when ALLOW_GUEST=true
  user   connected their own workspace; it travels inside the token, encrypted (Fernet), only when ALLOW_CONNECT=true
"""
import base64
import hashlib
import hmac
import json
import re
import time

from fastapi import Header, HTTPException, Request, status

from app.core.config import get_settings, use_catalog
from app.core.workspace import Workspace, seal, unseal, use_workspace

MIN_SECRET_LENGTH = 32
ADMIN = "admin"
GUEST = "guest"
USER = "user"
READ_METHODS = {"GET", "HEAD", "OPTIONS"}
# Read-only routes a guest still may not see (workspace identity and connection details)
GUEST_BLOCKED_PREFIXES = ("/api/databricks", "/api/sql/")  # the SQL Editor reads every catalog
# Unity Catalog names we accept from the browser: letters, digits and _ (safe to quote everywhere)
CATALOG_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,127}$")


def auth_required() -> bool:
    return bool(get_settings().app_password)


def guest_allowed() -> bool:
    return auth_required() and get_settings().allow_guest


def _secret_text() -> str:
    return get_settings().auth_secret or ""


def secret_ready() -> bool:
    return len(_secret_text()) >= MIN_SECRET_LENGTH


def connect_allowed() -> bool:
    """Connecting needs the switch on AND a strong AUTH_SECRET (it signs and encrypts the session)."""
    return bool(get_settings().allow_connect) and secret_ready()


def _secret() -> bytes:
    if not secret_ready():
        raise RuntimeError(f"AUTH_SECRET must be at least {MIN_SECRET_LENGTH} characters when APP_PASSWORD is set.")
    return _secret_text().encode()


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _sign(body: str) -> str:
    return _b64(hmac.new(_secret(), body.encode(), hashlib.sha256).digest())


def create_token(now: float | None = None, role: str = ADMIN, ws: Workspace | None = None) -> dict:
    """A signed token for this role. A user token also carries their workspace, encrypted."""
    settings = get_settings()
    hours = {GUEST: settings.guest_token_hours, USER: settings.connect_token_hours}.get(role, settings.auth_token_hours)
    expires_at = int((now or time.time()) + hours * 3600)
    claims = {"exp": expires_at, "role": role}
    if ws is not None:
        claims["ws"] = seal(ws, _secret().decode())
    body = _b64(json.dumps(claims).encode())
    return {"token": f"{body}.{_sign(body)}", "expires_at": expires_at, "role": role}


def read_token(token: str, now: float | None = None) -> dict | None:
    """The token's claims if it is genuine and not expired, else None."""
    try:
        body, signature = token.split(".")
        if not hmac.compare_digest(signature, _sign(body)):
            return None  # changed or forged
        claims = json.loads(_unb64(body))
        if claims["exp"] <= (now or time.time()):
            return None  # expired
        out = {"exp": claims["exp"], "role": claims.get("role", ADMIN)}  # tokens from before roles were admin
        if "ws" in claims:
            out["ws"] = claims["ws"]
        return out
    except (ValueError, KeyError, TypeError, AttributeError):
        return None


def verify_token(token: str, now: float | None = None) -> bool:
    return read_token(token, now) is not None


def check_password(password: str) -> bool:
    # compare_digest takes the same time whether the first or the last character is wrong
    return hmac.compare_digest(password.encode(), get_settings().app_password.encode())


def _unauthorized(message: str) -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, message, headers={"WWW-Authenticate": "Bearer"})


def authorize(method: str, path: str, authorization: str | None) -> Workspace | None:
    """Checks the request. Returns the connected user's workspace, or None for the server's own workspace."""
    scheme, _, token = (authorization or "").partition(" ")
    claims = read_token(token) if scheme.lower() == "bearer" and token and secret_ready() else None

    # Connected user: works on their own workspace (even when login is off), never on ours
    if claims is not None and claims["role"] == USER:
        ws = unseal(claims.get("ws", ""), _secret_text()) if connect_allowed() else None
        if ws is None:
            raise _unauthorized("Your Databricks session has expired. Connect again.")
        return ws

    if not auth_required():
        return None
    if claims is None or (claims["role"] == GUEST and not get_settings().allow_guest):
        raise _unauthorized("Please log in.")
    if claims["role"] == GUEST:
        if method not in READ_METHODS:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Guest mode is read-only. Log in to make changes.")
        if path.startswith(GUEST_BLOCKED_PREFIXES):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Guests can't view workspace connection details.")
    return None


def _is_guest(authorization: str | None) -> bool:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token or not secret_ready():
        return False
    claims = read_token(token)
    return bool(claims) and claims["role"] == GUEST


def choose_catalog(header: str | None, authorization: str | None) -> str | None:
    """The catalog the request asked for, or None for the default. Guests always use the default."""
    if not header or _is_guest(authorization):
        return None
    name = header.strip()
    if not CATALOG_RE.fullmatch(name):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid catalog name: use letters, digits and _ only.")
    return name


async def require_auth(
    request: Request,
    authorization: str | None = Header(default=None),
    x_dataflow_catalog: str | None = Header(default=None),
) -> None:
    """FastAPI dependency on every protected route: who may do what, on which workspace, in which catalog.

    async on purpose: it runs in the request's own context, so the workspace and catalog set here are the ones
    the route (and every service) sees. A sync dependency runs in a worker thread and the setting would be lost.
    """
    use_workspace(authorize(request.method, request.url.path, authorization))
    use_catalog(choose_catalog(x_dataflow_catalog, authorization))
