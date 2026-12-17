"""AI Pipeline Builder (Phase 14): plan a whole pipeline from one file, then land the file.

Phase 41: several files at once. Repeat the `file` and `source_name` fields, one pair per file. Files with the same
source name are one source (they must have the same columns), and each other name is a source of its own.

Only two new routes. The Build steps after landing reuse the existing routes, which check every config against
the real tables: run and poll the pipeline (/api/bronze/pipeline/run and /status), save Silver
(PUT /api/silver/sources/{name}), save Gold (PUT /api/gold/tables/{name}) and save the dashboard
(PUT /api/dashboards/{name}).
"""
from typing import Annotated

from fastapi import APIRouter, File, Form, UploadFile
from pydantic import StringConstraints

from app.core.config import get_settings
from app.services import ai_plan_service, bronze_service, databricks_service, file_service, upload_service

router = APIRouter(prefix="/api/builder", tags=["builder"])
SOURCE_NAME = r"^[A-Za-z_][A-Za-z0-9_]*$"
MAX_FILES = 10
SourceName = Annotated[str, StringConstraints(min_length=1, max_length=100, pattern=SOURCE_NAME)]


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


def _check_count(files: list[UploadFile]) -> None:
    if not files:
        raise ValueError("Choose at least one file.")
    if len(files) > MAX_FILES:
        raise ValueError(f"Choose at most {MAX_FILES} files at once.")


def _groups(files: list[UploadFile], source_names: list[str]) -> dict[str, list[UploadFile]]:
    """{source name: its files}, in the order the names first appear. One source name for all files also works."""
    _check_count(files)
    if len(source_names) == 1:
        source_names = source_names * len(files)
    if len(source_names) != len(files):
        raise ValueError("Give one source name per file.")
    groups: dict[str, list[UploadFile]] = {}
    for file, name in zip(files, source_names, strict=True):
        groups.setdefault(name.lower(), []).append(file)
    for name in groups:
        _new_source(name)
    return groups


def _same_shape(name: str, landed: list[tuple[bytes, str, str]], previews: list[dict]) -> None:
    """Files of one source must have the same type and columns, or Bronze would mix two tables in one."""
    first_ext, first_cols = landed[0][2], [ai_plan_service.clean_column(c["name"]) for c in previews[0]["columns"]]
    for (_, filename, ext), preview in zip(landed[1:], previews[1:], strict=True):
        cols = [ai_plan_service.clean_column(c["name"]) for c in preview["columns"]]
        if ext != first_ext or sorted(cols) != sorted(first_cols):
            raise ValueError(f"The files for source '{name}' differ: {filename} has other columns or another type "
                             "than the first file. Give it its own source name.")


@router.post("/plan")
def plan(
    file: list[UploadFile] = File(...),
    source_name: list[SourceName] = Form(...),
    instruction: str = Form("", max_length=300),
):
    """Preview the files and ask the AI for the whole plan. Nothing is stored."""
    groups = _groups(file, source_name)
    previews, files_by_source = {}, {}
    for name, files in groups.items():
        landed = [_landing_file(f) for f in files]
        shown = [file_service.build_preview(raw, ext) for raw, _, ext in landed]
        _same_shape(name, landed, shown)
        previews[name] = shown[0]
        files_by_source[name] = [f.filename for f in files]
    plan = ai_plan_service.make_multi_plan(previews, instruction)
    sources = [{"source_name": name, "files": files_by_source[name], "preview": previews[name]} for name in previews]
    return {"preview": previews[plan.get("source_name", next(iter(previews)))], "sources": sources, "plan": plan}


@router.post("/land", status_code=201)
def land(
    file: list[UploadFile] = File(...),
    source_name: str = Form(..., min_length=1, max_length=100, pattern=SOURCE_NAME),
):
    """Build step 1, once per source: store its files (Excel as CSV) and register it as a Bronze source."""
    _check_count(file)
    name = _new_source(source_name)
    landed = [_landing_file(f) for f in file]
    stored = [file_service.sanitize_filename(filename) for _, filename, _ in landed]
    if len(set(stored)) != len(stored):
        raise ValueError(f"Two files for source '{name}' have the same name. Rename one and try again.")
    uploads = [upload_service.save_upload(raw, filename, name) for raw, filename, _ in landed]
    return {"upload": uploads[0], "uploads": uploads, "source": bronze_service.register_source(name)}
