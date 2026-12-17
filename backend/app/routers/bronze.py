from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from app.schemas.bronze import RegisterBronzeSourceRequest, RunPipelineRequest, SetEnabledRequest
from app.services import bronze_service, layer_delete_service, pipeline_service

router = APIRouter(prefix="/api/bronze", tags=["bronze"])


# ---------- Source config (5.1) ----------
@router.get("/sources")
def list_sources():
    return bronze_service.list_sources()


@router.post("/sources", status_code=201)
def register_source(body: RegisterBronzeSourceRequest):
    return bronze_service.register_source(body.source_name, body.reader_options)


@router.patch("/sources/{source_name}")
def set_enabled(source_name: str, body: SetEnabledRequest):
    return bronze_service.set_enabled(source_name, body.enabled)


class DeleteRequest(BaseModel):
    confirm: str = Field(..., max_length=100)  # the source name, typed again


@router.get("/sources/{source_name}/delete-check")
def delete_check(source_name: str):
    """What removing this source from Bronze would remove, and anything that blocks it. Changes nothing."""
    return layer_delete_service.bronze_delete_check(source_name)


@router.post("/sources/{source_name}/delete")
def delete_registration(source_name: str, body: DeleteRequest):
    """Removes the Bronze setup only; the landed files and upload log stay."""
    return layer_delete_service.delete_bronze(source_name, body.confirm)


# ---------- Pipeline (5.2 + 5.3) ----------
@router.post("/pipeline/deploy")
def deploy_pipeline():
    return pipeline_service.deploy_bronze_pipeline()


@router.post("/pipeline/run", status_code=202)
def run_pipeline(body: RunPipelineRequest):
    return pipeline_service.run_bronze_pipeline(body.full_refresh)


@router.post("/pipeline/stop")
def stop_pipeline():
    """Stops the run in progress. Finished tables keep their data; the next run continues from there."""
    return pipeline_service.stop_bronze_pipeline()


@router.get("/pipeline/status")
def pipeline_status(update_id: str | None = Query(None)):
    return pipeline_service.get_bronze_status(update_id)

@router.get("/tables/{source_name}/preview")
def preview_table(source_name: str, limit: int = Query(50, ge=1, le=500)):
    return bronze_service.preview_table(source_name, limit)
