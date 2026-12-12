from fastapi import APIRouter

from app.services import source_service

router = APIRouter(prefix="/api/sources", tags=["sources"])


@router.get("")
def list_sources():
    return source_service.list_sources()


@router.get("/{source_name}/files")
def list_source_files(source_name: str):
    return source_service.list_source_files(source_name)