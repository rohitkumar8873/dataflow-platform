from fastapi import APIRouter

from app.schemas.silver import SilverConfigRequest
from app.services import silver_service

router = APIRouter(prefix="/api/silver", tags=["silver"])


@router.get("/sources")
def list_configs():
    return silver_service.list_configs()


@router.get("/sources/{source_name}")
def get_source(source_name: str):
    return silver_service.get_source(source_name)


@router.post("/sources/{source_name}/preview")
def preview(source_name: str, body: SilverConfigRequest):
    return silver_service.preview(source_name, body)


@router.put("/sources/{source_name}")
def save_config(source_name: str, body: SilverConfigRequest):
    return silver_service.save_config(source_name, body)