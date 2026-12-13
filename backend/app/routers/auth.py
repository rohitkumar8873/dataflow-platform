"""Login API. These routes stay open; everything else needs the token they hand out."""
import time

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.core.auth import auth_required, check_password, create_token

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=200)


@router.get("/status")
def auth_status() -> dict:
    """Tells the frontend whether to show the login screen."""
    return {"auth_required": auth_required()}


@router.post("/login")
def login(body: LoginRequest) -> dict:
    if not auth_required():
        return {"token": None, "expires_at": None}
    if not check_password(body.password):
        time.sleep(1)  # slows down password guessing
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong password.")
    return create_token()