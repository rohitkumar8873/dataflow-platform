"""AI Pipeline Builder (Phase 14): plan a whole pipeline from one file, then land the file.

Only two new routes. The Build steps after landing reuse the existing routes, which check every config against
the real tables: run and poll the pipeline (/api/bronze/pipeline/run and /status), save Silver
(PUT /api/silver/sources/{name}), save Gold (PUT /api/gold/tables/{name}) and save the dashboard
(PUT /api/dashboards/{name}).
"""
from fastapi import APIRouter, File, Form, UploadFile

from app.core.config import get_settings
from app.services import ai_plan_service, bronze_service, databricks_service, file_service, upload_service

router = APIRouter(prefix="/api/builder", tags=["builder"])
SOURCE_NAME = r"^[A-Za-z_][A-Za-z0-9_]*$"


def source_in_use(source_name: str) -> bool:
    """True when files were already uploaded under this name (a new file would be mixed with them)."""
    rows = databricks_service.query_rows(
        f"SELECT COUNT(*) AS files FROM {upload_service.uploads_table()} WHERE source_name = :name",
        {"name": source_name})
    return bool(rows and rows[0]["files"])


def _new_source(source_name: str) -> str:
    name = source_name.lower()
    if source_in_use(name):
        raise ValueError(f"A source named '{name}' already exists. Pick a new name so its data isn't mixed with this file.")
    return name


JSON_LINES = ("jsonl", "ndjson")


def _landing_file(file: UploadFile) -> tuple[bytes, str, str]:
    """Read and check the upload, then convert it to a type Auto Loader can read (Excel -> CSV).

    A .jsonl or .ndjson file is JSON Lines: it is checked and stored as JSON (one array in a .json file).
    """
    raw = file.file.read(get_settings().upload_max_bytes + 1)
    filename = file.filename or ""
    if file_service.get_extension(filename) in JSON_LINES:
        filename = filename.rsplit(".", 1)[0] + ".json"
    ext = file_service.validate_upload(filename, len(raw))
    try:
        return ai_plan_service.to_landing_file(raw, filename, ext)
    except Exception as exc:  # any parse error means the file can't be used
        raise ValueError(f"Could not read the file as {ext.upper()}: {exc}") from exc


@router.post("/plan")
def plan(
    file: UploadFile = File(...),
    source_name: str = Form(..., min_length=1, max_length=100, pattern=SOURCE_NAME),
    instruction: str = Form("", max_length=300),
):
    """Preview the file and ask the AI for the whole plan. Nothing is stored."""
    name = _new_source(source_name)
    raw, _, ext = _landing_file(file)
    preview = file_service.build_preview(raw, ext)
    return {"preview": preview, "plan": ai_plan_service.make_plan(name, preview, instruction)}


@router.post("/land", status_code=201)
def land(
    file: UploadFile = File(...),
    source_name: str = Form(..., min_length=1, max_length=100, pattern=SOURCE_NAME),
):
    """Build step 1: store the file (Excel as CSV) and register it as a Bronze source."""
    name = _new_source(source_name)
    raw, filename, _ = _landing_file(file)
    upload = upload_service.save_upload(raw, filename, name)
    return {"upload": upload, "source": bronze_service.register_source(name)}
