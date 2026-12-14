"""Login for the deployed app: an admin password, plus an optional read-only guest mode.

The password and the signing secret live only in backend environment variables (Render), never in React.
If APP_PASSWORD is empty (local development), login is switched off and every request is allowed.
Tokens are signed with HMAC-SHA256, so the backend can check them without storing anything.
Each token carries a role: "admin" (password) or "guest" (read-only, only when ALLOW_GUEST=true).
"""
import base64
import hashlib
import hmac
import json
import time

from fastapi import Header, HTTPException, Request, status

from app.core.config import get_settings

MIN_SECRET_LENGTH = 32
ADMIN = "admin"
GUEST = "guest"
READ_METHODS = {"GET", "HEAD", "OPTIONS"}
# Read-only routes a guest still may not see (workspace identity and connection details)
GUEST_BLOCKED_PREFIXES = ("/api/databricks",)


def auth_required() -> bool:
    return bool(get_settings().app_password)


def guest_allowed() -> bool:
    return auth_required() and get_settings().allow_guest


def _secret() -> bytes:
    secret = get_settings().auth_secret
    if len(secret) < MIN_SECRET_LENGTH:
        raise RuntimeError(f"AUTH_SECRET must be at least {MIN_SECRET_LENGTH} characters when APP_PASSWORD is set.")
    return secret.encode()


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _sign(body: str) -> str:
    return _b64(hmac.new(_secret(), body.encode(), hashlib.sha256).digest())


def create_token(now: float | None = None, role: str = ADMIN) -> dict:
    """A signed token for this role. Guests get a shorter lifetime (GUEST_TOKEN_HOURS)."""
    settings = get_settings()
    hours = settings.guest_token_hours if role == GUEST else settings.auth_token_hours
    expires_at = int((now or time.time()) + hours * 3600)
    body = _b64(json.dumps({"exp": expires_at, "role": role}).encode())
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
        return {"exp": claims["exp"], "role": claims.get("role", ADMIN)}  # tokens from before roles were admin
    except (ValueError, KeyError, TypeError, AttributeError):
        return None


def verify_token(token: str, now: float | None = None) -> bool:
    return read_token(token, now) is not None


def check_password(password: str) -> bool:
    # compare_digest takes the same time whether the first or the last character is wrong
    return hmac.compare_digest(password.encode(), get_settings().app_password.encode())


def require_auth(request: Request, authorization: str | None = Header(default=None)) -> None:
    """FastAPI dependency: every protected route needs 'Authorization: Bearer <token>'.

    Guests are read-only: only GET/HEAD/OPTIONS, and never the Databricks connection routes.
    This is enforced here on the backend, so calling the API directly doesn't get around it.
    """
    if not auth_required():
        return
    scheme, _, token = (authorization or "").partition(" ")
    claims = read_token(token) if scheme.lower() == "bearer" else None
    if claims is None or (claims["role"] == GUEST and not get_settings().allow_guest):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please log in.", headers={"WWW-Authenticate": "Bearer"})
    if claims["role"] == GUEST:
        if request.method not in READ_METHODS:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Guest mode is read-only. Log in to make changes.")
        if request.url.path.startswith(GUEST_BLOCKED_PREFIXES):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Guests can't view workspace connection details.")
