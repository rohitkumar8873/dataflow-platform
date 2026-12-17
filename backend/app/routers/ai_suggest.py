"""AI-suggested pipeline configs. Suggestions only: nothing is saved or run here."""
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.services import ai_config_service, check_fix_service

router = APIRouter(prefix="/api/ai/suggest", tags=["ai"])


class SuggestRequest(BaseModel):
    source_name: str = Field(..., min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_]+$")


@router.post("/silver")
def suggest_silver(body: SuggestRequest) -> dict:
    try:
        return ai_config_service.suggest_silver(body.source_name)
    except ValueError as error:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(error)) from None


@router.post("/gold")
def suggest_gold(body: SuggestRequest) -> dict:
    try:
        return ai_config_service.suggest_gold(body.source_name)
    except ValueError as error:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(error)) from None


class CheckFixRequest(SuggestRequest):
    check: str = Field(..., min_length=1, max_length=100, pattern=r"^[A-Za-z_][A-Za-z0-9_]*$")


@router.post("/check-fix")
def suggest_check_fix(body: CheckFixRequest) -> dict:
    """A proposed fix for a failing Silver check, dry-run on the real table. Saved only by the Silver save."""
    try:
        return check_fix_service.suggest_fix(body.source_name, body.check)
    except ValueError as error:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(error)) from None
