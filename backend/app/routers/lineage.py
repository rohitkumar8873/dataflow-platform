"""Data lineage API: read-only graph of sources, layer tables and dashboards."""
from typing import Literal

from fastapi import APIRouter

from app.services import lineage_service

router = APIRouter(prefix="/api/lineage", tags=["lineage"])


@router.get("")
def get_lineage() -> dict:
    """Every source, Bronze/Silver/Gold table and dashboard, with the edges between them."""
    return lineage_service.build_lineage()


@router.get("/tables/{layer}/{name}")
def table_stats(layer: Literal["bronze", "silver", "gold"], name: str) -> dict:
    """Row count and a few sample rows of one table."""
    return lineage_service.table_stats(layer, name)
