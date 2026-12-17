"""Login API. These routes stay open; everything else needs the token they hand out."""
import logging
import time

from databricks.sdk import WorkspaceClient
from databricks.sdk.config import Config
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.core.auth import (
    GUEST, USER, auth_required, check_password, connect_allowed, create_token, guest_allowed,
)
from app.core.workspace import Workspace, normalize

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/auth", tags=["auth"])

NO_LOGIN = {"token": None, "expires_at": None, "role": None}


class LoginRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=200)


class ConnectRequest(BaseModel):
    host: str = Field(..., min_length=1, max_length=300)
    token: str = Field(..., min_length=1, max_length=500)
    warehouse_id: str = Field(..., min_length=1, max_length=64)


@router.get("/status")
def auth_status() -> dict:
    """Tells the frontend whether to show the login screen, and which other options to offer."""
    return {"auth_required": auth_required(), "guest_allowed": guest_allowed(), "connect_allowed": connect_allowed()}


@router.post("/login")
def login(body: LoginRequest) -> dict:
    if not auth_required():
        return NO_LOGIN
    if not check_password(body.password):
        time.sleep(1)  # slows down password guessing
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong password.")
    return create_token()


@router.post("/guest")
def guest_login() -> dict:
    """A read-only token without a password, only when ALLOW_GUEST=true."""
    if not auth_required():
        return NO_LOGIN
    if not guest_allowed():
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Guest mode is switched off.")
    return create_token(role=GUEST)


def check_connection(ws: Workspace) -> dict:
    """Two cheap read-only calls prove the host, token and warehouse are right. Raises if not."""
    client = WorkspaceClient(config=Config(host=ws.host, token=ws.token, auth_type="pat", retry_timeout_seconds=20))
    me = client.current_user.me()
    warehouse = client.warehouses.get(ws.warehouse_id)
    return {"user": me.user_name, "warehouse": warehouse.name}


SCOPE_HINT = ("This token only has limited scopes (for example \"BI Tools\", which allows SQL queries only). "
              "DataFlow also runs pipelines, jobs, files and secrets: generate a new token with a lifetime over 31 days, scope type "
              "\"Other APIs\" and Full access to every scope, then connect again.")


def _short(error: Exception) -> str:
    text = str(error).strip().splitlines()
    first = (text[0] if text else type(error).__name__)
    if "scope(s)" in first or "sql:restricted-query" in first:
        return SCOPE_HINT
    return first[:200]


@router.post("/connect")
def connect(body: ConnectRequest) -> dict:
    """Connect your own Databricks: test it, then return a session that carries it (encrypted). Nothing is stored."""
    if not connect_allowed():
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Connecting your own Databricks workspace is switched off.")
    try:
        ws = normalize(body.host, body.token, body.warehouse_id)
    except ValueError as error:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(error)) from None
    try:
        info = check_connection(ws)
    except Exception as error:  # noqa: BLE001 - any SDK or network error means "could not connect"
        logger.info("Connect test failed for %s: %s", ws.host, type(error).__name__)  # never log the token
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Could not connect: {_short(error)}") from None
    return {**create_token(role=USER, ws=ws), **info, "host": ws.host}
