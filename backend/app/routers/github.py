from fastapi import APIRouter
from pydantic import BaseModel, Field, SecretStr

from app.services import github_service

router = APIRouter(prefix="/api/github", tags=["github"])


class ConnectRequest(BaseModel):
    repo: str = Field(..., min_length=3, max_length=150)
    token: SecretStr  # hidden in errors and logs; stored only in the Databricks secret scope


class PushRequest(BaseModel):
    message: str | None = Field(None, max_length=200)


@router.get("/status")
def status():
    return github_service.status()


@router.post("/connect")
def connect(body: ConnectRequest):
    return github_service.connect(body.repo, body.token.get_secret_value())


@router.delete("/connect")
def disconnect():
    return github_service.disconnect()


@router.post("/push")
def push(body: PushRequest):
    return github_service.push(body.message)
