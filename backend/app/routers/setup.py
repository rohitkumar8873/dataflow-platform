"""Set up the current workspace for DataFlow (the server's, or a connected user's)."""
from fastapi import APIRouter, HTTPException, status

from app.core.config import _base_settings, get_settings
from app.services import setup_service

router = APIRouter(prefix="/api/setup", tags=["setup"])


@router.get("/status")
def get_setup_status() -> dict:
    """What exists already. Cheap: Databricks API only, the SQL warehouse is not started."""
    try:
        return setup_service.setup_status()
    except Exception as error:  # noqa: BLE001
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Could not check the workspace: {error}") from None


@router.post("/workspace")
def set_up_workspace() -> dict:
    """Creates whatever is missing (IF NOT EXISTS everywhere) and deploys the pipeline. Safe to run again."""
    return setup_service.run_setup()


@router.get("/catalog")
def current_catalog() -> dict:
    """The catalog this request works in, for the badge on every page. Settings only: no Databricks call."""
    current = get_settings().databricks_catalog
    default = _base_settings().databricks_catalog
    return {"catalog": current, "default": default, "is_default": current == default}


@router.get("/bundle")
def download_bundle():
    from fastapi.responses import Response  # local imports keep the file header unchanged
    from app.services import bundle_service
    data, filename = bundle_service.build_zip()
    return Response(data, media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@router.get("/project")
def download_project():
    from fastapi.responses import Response  # local imports keep the file header unchanged
    from app.services import project_service
    archive, filename = project_service.build_zip()
    return Response(archive, media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})
