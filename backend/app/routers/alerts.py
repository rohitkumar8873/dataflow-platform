"""Alerts API: failed runs, schedule problems and data quality drops, worked out on request."""
from fastapi import APIRouter

from app.services import alerts_service

router = APIRouter(prefix="/api/alerts", tags=["alerts"])


@router.get("")
def get_alerts() -> dict:
    """Everything that needs attention now, most serious first. Read-only."""
    return alerts_service.get_alerts()
