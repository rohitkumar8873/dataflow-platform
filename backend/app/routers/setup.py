"""Set up the current workspace for DataFlow (the server's, or a connected user's)."""
from fastapi import APIRouter, HTTPException, status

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
