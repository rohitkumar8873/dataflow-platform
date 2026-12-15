from fastapi import APIRouter, status

from app.core.config import get_settings
from app.schemas.catalog import CreateCatalogRequest, CreateSchemaRequest
from app.services import catalog_service, databricks_service
from app.core.workspace import current_workspace
from app.services.databricks_service import current_host
from app.core.config import use_catalog
from app.services import setup_service

router = APIRouter(prefix="/api/databricks", tags=["Databricks"])


@router.get("/status")
def databricks_status():
    """Is Databricks configured and reachable? Never returns the token."""
    settings = get_settings()
    if current_workspace() is None and not settings.databricks_configured:
        return {"configured": False}
    return {
        "configured": True,
        "host": current_host(),
        "user": databricks_service.get_current_user(),
        "warehouse": databricks_service.get_warehouse_info(),
        "default_catalog": settings.databricks_catalog,
        "landing_volume_path": settings.landing_volume_path,
    }


@router.get("/catalogs")
def get_catalogs():
    return catalog_service.list_catalogs()


@router.post("/catalogs", status_code=status.HTTP_201_CREATED)
def create_catalog(request: CreateCatalogRequest):
    created = catalog_service.create_catalog(request.name, request.comment)
    if request.setup:
        use_catalog(request.name)  # only for the rest of this request: setup runs inside the new catalog
        created["setup"] = setup_service.run_setup()
    return created


@router.get("/catalogs/{catalog}/schemas")
def get_schemas(catalog: str):
    return catalog_service.list_schemas(catalog)


@router.post("/catalogs/{catalog}/schemas", status_code=status.HTTP_201_CREATED)
def create_schema(catalog: str, request: CreateSchemaRequest):
    return catalog_service.create_schema(catalog, request.name, request.comment)


@router.get("/catalogs/{catalog}/schemas/{schema}/volumes")
def get_volumes(catalog: str, schema: str):
    return catalog_service.list_volumes(catalog, schema)