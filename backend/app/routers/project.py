"""Project details for the current catalog (each catalog is one project)."""
from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.services import project_info_service

router = APIRouter(prefix="/api/project", tags=["project"])


class InfoUpdate(BaseModel):
    name: str | None = Field(None, max_length=80)
    tagline: str | None = Field(None, max_length=200)


@router.get("/info")
def get_info():
    return project_info_service.get_info()


@router.put("/info")
def update_info(body: InfoUpdate):
    return project_info_service.update_info(body.model_dump(exclude_none=True))
