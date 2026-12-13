"""Pipeline monitoring API: read-only run history and data quality."""
from fastapi import APIRouter, Query

from app.services import monitoring_service

router = APIRouter(prefix="/api/monitoring", tags=["monitoring"])


@router.get("/runs")
def list_runs(limit: int = Query(10, ge=1, le=25)) -> dict:
    """Latest pipeline runs, newest first."""
    return monitoring_service.list_runs(limit)


@router.get("/runs/{update_id}")
def get_run(update_id: str) -> dict:
    """One run with per-table rows, data quality and error messages."""
    return monitoring_service.get_run(update_id)
