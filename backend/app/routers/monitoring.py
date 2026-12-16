"""Pipeline monitoring API: read-only run history and data quality."""
from fastapi import APIRouter, Query

from app.services import monitoring_service, quality_service

router = APIRouter(prefix="/api/monitoring", tags=["monitoring"])


@router.get("/runs")
def list_runs(limit: int = Query(10, ge=1, le=25)) -> dict:
    """Latest pipeline runs, newest first."""
    return monitoring_service.list_runs(limit)


@router.get("/runs/{update_id}")
def get_run(update_id: str) -> dict:
    """One run with per-table rows, data quality and error messages."""
    return monitoring_service.get_run(update_id)


@router.get("/quality")
def quality_history(limit: int = Query(10, ge=1, le=25)) -> dict:
    """How every Silver check did across the latest runs: per-run counts, trends and pass rates."""
    return quality_service.quality_history(limit)
