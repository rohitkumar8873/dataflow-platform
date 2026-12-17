from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, SecretStr

from app.services import api_notebook_service, api_saved_service, api_source_service

router = APIRouter(prefix="/api/api-sources", tags=["api-sources"])


class FetchRequest(BaseModel):
    source_name: str = Field(..., min_length=1, max_length=60)
    url: str = Field(..., min_length=8, max_length=2000)
    records_path: str = Field("", max_length=200)
    auth_header: str = Field("Authorization", max_length=100)
    api_key: SecretStr | None = None  # SecretStr: hidden in errors and logs
    remember_key: bool = True
    layout: Literal["auto", "rows", "columns"] = "auto"
    keep: list[str] = Field(default_factory=list, max_length=20)


class DetectRequest(BaseModel):
    source_name: str = Field(..., min_length=1, max_length=60)
    url: str = Field(..., min_length=8, max_length=2000)
    auth_header: str = Field("Authorization", max_length=100)
    api_key: SecretStr | None = None
    remember_key: bool = True
    use_ai: bool = True


class NotebookRunRequest(BaseModel):
    source_name: str = Field(..., min_length=1, max_length=60)
    url: str = Field(..., min_length=8, max_length=2000)
    records_path: str = Field("", max_length=200)
    layout: Literal["auto", "rows", "columns"] = "auto"
    keep: list[str] = Field(default_factory=list, max_length=20)
    auth_header: str = Field("Authorization", max_length=100)
    use_ai: bool = True
    run_pipeline: bool = True
    api_key: SecretStr | None = None


class SaveRequest(BaseModel):
    url: str = Field(..., min_length=8, max_length=2000)
    records_path: str = Field("", max_length=200)
    layout: Literal["auto", "rows", "columns"] = "auto"
    keep: list[str] = Field(default_factory=list, max_length=20)
    auth_header: str = Field("Authorization", max_length=100)
    incremental_column: str = Field("", max_length=200)
    on_schedule: bool = True


class OnScheduleRequest(BaseModel):
    on_schedule: bool


class RunSavedRequest(BaseModel):
    run_pipeline: bool = True


def _key(secret: SecretStr | None) -> str | None:
    return (secret.get_secret_value().strip() if secret else "") or None


def _checked(source_name: str) -> str:
    if not api_source_service.SOURCE_RE.match(source_name):
        raise ValueError("Source name: lowercase letters, numbers and _ only, starting with a letter.")
    return source_name


# ---------- saved API sources: fetched again by hand or before every scheduled pipeline run ----------
@router.get("/saved")
def list_saved():
    return api_saved_service.list_saved()


@router.put("/saved/{source_name}")
def save_source(source_name: str, body: SaveRequest):
    return api_saved_service.save(source_name, **body.model_dump())


@router.patch("/saved/{source_name}")
def set_on_schedule(source_name: str, body: OnScheduleRequest):
    return api_saved_service.set_on_schedule(source_name, body.on_schedule)


@router.post("/saved/{source_name}/run", status_code=201)
def run_saved(source_name: str, body: RunSavedRequest):
    return api_saved_service.run_now(source_name, body.run_pipeline)


@router.post("/saved/{source_name}/reset-watermark")
def reset_watermark(source_name: str):
    return api_saved_service.reset_watermark(source_name)


@router.delete("/saved/{source_name}")
def remove_saved(source_name: str):
    """Forgets the saved settings. The landed data and tables stay."""
    return api_saved_service.remove(source_name)


@router.post("/fetch", status_code=201)
def fetch(body: FetchRequest):
    return api_source_service.fetch_to_landing(
        body.source_name.strip(), body.url, body.records_path.strip(), body.auth_header, _key(body.api_key),
        body.remember_key, body.layout, body.keep,
    )


@router.post("/detect")
def detect(body: DetectRequest):
    """Fetch once and show where the records are (AI + rules) with a preview. Lands nothing."""
    return api_source_service.detect(body.source_name.strip(), body.url, body.auth_header, _key(body.api_key),
                                     body.remember_key, body.use_ai)


@router.post("/notebook-runs", status_code=201)
def start_notebook_run(body: NotebookRunRequest):
    """Run the fetch inside Databricks, in the DataFlow API notebook. The key stays in the secret scope."""
    return api_notebook_service.start_run(**{**body.model_dump(exclude={"api_key"}), "api_key": _key(body.api_key)})


@router.get("/notebook-runs/{run_id}")
def notebook_run_status(run_id: int):
    return api_notebook_service.run_status(run_id)


@router.get("/{source_name}/key")
def key_status(source_name: str):
    """Only says whether a key is saved. The key itself is never returned."""
    return {"source_name": source_name, "has_key": api_source_service.load_key(_checked(source_name)) is not None}


@router.delete("/{source_name}/key")
def forget_key(source_name: str):
    api_source_service.delete_key(_checked(source_name))
    return {"source_name": source_name, "has_key": False}
