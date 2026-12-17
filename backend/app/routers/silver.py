from typing import get_args
 
from fastapi import APIRouter
from pydantic import BaseModel, Field
 
from app.schemas.silver import ActionType, CaseType, CastType, SilverConfigRequest
from app.services import layer_delete_service, silver_service
 
router = APIRouter(prefix="/api/silver", tags=["silver"])
 
 
@router.get("/options")
def rule_options():
    """Allowed values for the rule editor, read from the Pydantic types (single source of truth)."""
    return {
        "cast_types": list(get_args(CastType)),
        "case_options": list(get_args(CaseType)),
        "actions": list(get_args(ActionType)),
        "date_format_examples": [
            "yyyy-MM-dd", "dd/MM/yyyy", "MM/dd/yyyy", "dd-MM-yyyy", "yyyy/MM/dd",
            "dd.MM.yyyy", "yyyyMMdd", "dd-MMM-yyyy", "yyyy-MM-dd HH:mm:ss", "dd/MM/yyyy HH:mm",
        ],
    }
 
 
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
 

class DeleteRequest(BaseModel):
    confirm: str = Field(..., max_length=100)  # the source name, typed again


@router.get("/sources/{source_name}/delete-check")
def delete_check(source_name: str):
    """What deleting the Silver rules would remove, and anything that blocks it. Changes nothing."""
    return layer_delete_service.silver_delete_check(source_name)


@router.post("/sources/{source_name}/delete")
def delete_config(source_name: str, body: DeleteRequest):
    """Deletes the Silver rules. The pipeline drops the Silver and quarantine tables on its next run."""
    return layer_delete_service.delete_silver(source_name, body.confirm)
