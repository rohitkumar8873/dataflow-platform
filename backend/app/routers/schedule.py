"""Pipeline schedule API: one Databricks job per catalog that runs the DataFlow pipeline on a timer."""
from fastapi import APIRouter

from app.schemas.schedule import PauseRequest, ScheduleRequest
from app.services import schedule_service

router = APIRouter(prefix="/api/schedule", tags=["schedule"])


@router.get("")
def get_schedule() -> dict:
    """The current schedule (if any), its next run times and the latest scheduled runs."""
    return schedule_service.get_schedule()


@router.put("")
def save_schedule(body: ScheduleRequest) -> dict:
    """Create or change the schedule. Deploys the pipeline first so runs use the latest code."""
    return schedule_service.save_schedule(body)


@router.post("/pause")
def pause_schedule(body: PauseRequest) -> dict:
    return schedule_service.set_paused(body.paused)


@router.delete("")
def delete_schedule() -> dict:
    """Removes the schedule job. The pipeline and its tables stay as they are."""
    return schedule_service.delete_schedule()
