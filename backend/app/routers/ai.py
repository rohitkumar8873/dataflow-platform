from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.services import ai_service

router = APIRouter(prefix="/api/ai", tags=["ai"])


class AskRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=500)
    table: str | None = Field(None, max_length=300)  # "catalog.schema.table" from /info, or empty for all


@router.get("/info")
def info():
    """What the assistant can see and its limits (no credentials, no SQL execution)."""
    s = get_settings()
    return {
        "model": s.ai_model_endpoint,
        "max_rows": s.ai_max_rows,
        "timeout_seconds": s.ai_query_timeout_seconds,
        "tables": ai_service.schema_context().splitlines(),
    }


@router.post("/ask")
def ask(body: AskRequest):
    return ai_service.ask(body.question.strip(), (body.table or "").strip() or None)