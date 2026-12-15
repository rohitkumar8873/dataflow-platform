from fastapi import APIRouter
from pydantic import BaseModel, Field, SecretStr

from app.services import api_source_service

router = APIRouter(prefix="/api/api-sources", tags=["api-sources"])


class FetchRequest(BaseModel):
    source_name: str = Field(..., min_length=1, max_length=60)
    url: str = Field(..., min_length=8, max_length=2000)
    records_path: str = Field("", max_length=200)
    auth_header: str = Field("Authorization", max_length=100)
    api_key: SecretStr | None = None  # SecretStr: hidden in errors and logs
    remember_key: bool = True


def _checked(source_name: str) -> str:
    if not api_source_service.SOURCE_RE.match(source_name):
        raise ValueError("Source name: lowercase letters, numbers and _ only, starting with a letter.")
    return source_name


@router.post("/fetch", status_code=201)
def fetch(body: FetchRequest):
    key = body.api_key.get_secret_value().strip() if body.api_key else None
    return api_source_service.fetch_to_landing(
        body.source_name.strip(), body.url, body.records_path.strip(), body.auth_header, key or None, body.remember_key
    )


@router.get("/{source_name}/key")
def key_status(source_name: str):
    """Only says whether a key is saved. The key itself is never returned."""
    return {"source_name": source_name, "has_key": api_source_service.load_key(_checked(source_name)) is not None}


@router.delete("/{source_name}/key")
def forget_key(source_name: str):
    api_source_service.delete_key(_checked(source_name))
    return {"source_name": source_name, "has_key": False}
