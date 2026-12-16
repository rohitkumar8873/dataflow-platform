from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.services import source_service

router = APIRouter(prefix="/api/sources", tags=["sources"])


@router.get("")
def list_sources():
    return source_service.list_sources()


@router.get("/{source_name}/files")
def list_source_files(source_name: str):
    return source_service.list_source_files(source_name)

class DeleteRequest(BaseModel):
    confirm: str = Field(..., max_length=100)  # the source name, typed again


@router.get("/{source_name}/delete-check")
def delete_check(source_name: str):
    """What deleting this source would remove, and anything that blocks it. Changes nothing."""
    return source_service.delete_check(source_name)


@router.post("/{source_name}/delete")
def delete_source(source_name: str, body: DeleteRequest):
    """Deletes the landed files, the upload log rows, the Bronze setup and any saved API key."""
    return source_service.delete_source(source_name, body.confirm)
