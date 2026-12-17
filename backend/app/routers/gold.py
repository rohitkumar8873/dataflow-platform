from typing import get_args

from fastapi import APIRouter, Header, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.core.auth import _is_guest
from app.schemas.gold import AggFunc, GoldConfigRequest, JoinType
from app.services import gold_service, layer_delete_service

router = APIRouter(prefix="/api/gold", tags=["gold"])


@router.get("/options")
def rule_options():
    """Allowed values for the Gold editor, read from the Pydantic types (single source of truth)."""
    return {"functions": list(get_args(AggFunc)), "join_types": list(get_args(JoinType))}


@router.get("/silver-tables")
def silver_tables(catalog: str | None = Query(None, pattern=r"^[A-Za-z0-9_]+$", max_length=100),
                  authorization: str | None = Header(default=None)):
    """Silver tables for the pickers. With catalog=..., another catalog's (not for guests, who stay in theirs)."""
    if catalog and _is_guest(authorization):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Guests can only use the default catalog.")
    return gold_service.silver_tables(catalog)


@router.get("/tables")
def list_configs():
    return gold_service.list_configs()


@router.get("/tables/{gold_name}")
def get_config(gold_name: str):
    return gold_service.get_config(gold_name)


@router.post("/preview")
def preview(body: GoldConfigRequest):
    return gold_service.preview(body)


@router.put("/tables/{gold_name}")
def save_config(gold_name: str, body: GoldConfigRequest):
    return gold_service.save_config(gold_name, body)

class DeleteRequest(BaseModel):
    confirm: str = Field(..., max_length=100)  # the Gold table name, typed again


@router.get("/tables/{gold_name}/delete-check")
def delete_check(gold_name: str):
    """What deleting this Gold table would remove, and anything that blocks it. Changes nothing."""
    return layer_delete_service.gold_delete_check(gold_name)


@router.post("/tables/{gold_name}/delete")
def delete_config(gold_name: str, body: DeleteRequest):
    """Deletes the Gold table definition. The pipeline drops the table on its next run."""
    return layer_delete_service.delete_gold(gold_name, body.confirm)
