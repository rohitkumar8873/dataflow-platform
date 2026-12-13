from typing import get_args

from fastapi import APIRouter

from app.schemas.dashboard import ChartAgg, ChartSort, ChartSpec, ChartType, DashboardRequest
from app.services import dashboard_service

router = APIRouter(prefix="/api/dashboards", tags=["dashboards"])


# Fixed paths first, so "/options" is never read as a dashboard name
@router.get("/options")
def chart_options():
    """Allowed values for the chart editor, read from the Pydantic types (single source of truth)."""
    return {
        "chart_types": list(get_args(ChartType)),
        "aggregates": list(get_args(ChartAgg)),
        "sorts": list(get_args(ChartSort)),
    }


@router.get("/gold-tables")
def gold_tables():
    return dashboard_service.gold_tables()


@router.post("/chart-data")
def chart_data(body: ChartSpec):
    return dashboard_service.chart_data(body)


@router.get("")
def list_dashboards():
    return dashboard_service.list_dashboards()


@router.get("/{name}")
def get_dashboard(name: str):
    return dashboard_service.get_dashboard(name)


@router.put("/{name}")
def save_dashboard(name: str, body: DashboardRequest):
    return dashboard_service.save_dashboard(name, body)


@router.delete("/{name}")
def delete_dashboard(name: str):
    return dashboard_service.delete_dashboard(name)