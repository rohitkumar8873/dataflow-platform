"""Single-user login for the deployed app.

The password and the signing secret live only in backend environment variables (Render), never in React.
If APP_PASSWORD is empty (local development), login is switched off and every request is allowed.
Tokens are signed with HMAC-SHA256, so the backend can check them without storing anything.
"""
import base64
import hashlib
import hmac
import json
import time

from fastapi import Header, HTTPException, status

from app.core.config import get_settings

MIN_SECRET_LENGTH = 32


def auth_required() -> bool:
    return bool(get_settings().app_password)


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


def create_token(now: float | None = None) -> dict:
    """A token that proves the password was given, valid for AUTH_TOKEN_HOURS."""
    expires_at = int((now or time.time()) + get_settings().auth_token_hours * 3600)
    body = _b64(json.dumps({"exp": expires_at}).encode())
    return {"token": f"{body}.{_sign(body)}", "expires_at": expires_at}


def verify_token(token: str, now: float | None = None) -> bool:
    try:
        body, signature = token.split(".")
        if not hmac.compare_digest(signature, _sign(body)):
            return False  # changed or forged
        return json.loads(_unb64(body))["exp"] > (now or time.time())  # not expired
    except (ValueError, KeyError, TypeError):
        return False


def check_password(password: str) -> bool:
    # compare_digest takes the same time whether the first or the last character is wrong
    return hmac.compare_digest(password.encode(), get_settings().app_password.encode())


def require_auth(authorization: str | None = Header(default=None)) -> None:
    """FastAPI dependency: every protected route needs 'Authorization: Bearer <token>'."""
    if not auth_required():
        return
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not verify_token(token):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please log in.", headers={"WWW-Authenticate": "Bearer"})