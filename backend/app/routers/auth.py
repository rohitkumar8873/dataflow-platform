"""Login API. These routes stay open; everything else needs the token they hand out."""
import time

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.core.auth import GUEST, auth_required, check_password, create_token, guest_allowed

router = APIRouter(prefix="/api/auth", tags=["auth"])

NO_LOGIN = {"token": None, "expires_at": None, "role": None}


class LoginRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=200)


@router.get("/status")
def auth_status() -> dict:
    """Tells the frontend whether to show the login screen, and whether to offer guest mode."""
    return {"auth_required": auth_required(), "guest_allowed": guest_allowed()}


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
