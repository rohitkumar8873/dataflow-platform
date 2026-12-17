from fastapi import APIRouter, File, Form, Query, UploadFile
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.services import ai_plan_service, file_service, layer_delete_service, profile_service, upload_service

router = APIRouter(prefix="/api/uploads", tags=["uploads"])


@router.get("/config")
def upload_config():
    """Upload rules for the frontend, so React never hardcodes them."""
    settings = get_settings()
    return {
        "allowed_extensions": settings.upload_allowed_extensions_list,
        "max_mb": settings.upload_max_mb,
        "preview_rows": settings.upload_preview_rows,
    }


@router.post("/preview")
def preview_upload(file: UploadFile = File(...)):
    settings = get_settings()
    # Read at most limit + 1 bytes: enough to detect "too big" without loading a huge file
    data = file.file.read(settings.upload_max_bytes + 1)
    ext = file_service.validate_upload(file.filename, len(data))
    preview = file_service.build_preview(data, ext)
    return {
        "original_filename": file.filename,
        "filename": file_service.sanitize_filename(file.filename),
        "extension": ext,
        "size_bytes": len(data),
        **preview,
    }
    
@router.post("/profile")
def profile_upload(file: UploadFile = File(...)):
    """Column stats, histograms and suggested Silver rules for a chosen file. Nothing is stored."""
    data = file.file.read(get_settings().upload_max_bytes + 1)
    return profile_service.profile_bytes(data, file.filename or "")


@router.get("/sources/{source_name}/profile")
def profile_source(source_name: str):
    """The same profile for the latest file already landed for a source (used by the Silver page)."""
    return profile_service.profile_source(source_name)


@router.post("", status_code=201)
def upload_file(
    file: UploadFile = File(...),
    source_name: str = Form(..., min_length=1, max_length=100, pattern=r"^[A-Za-z_][A-Za-z0-9_]*$"),
):
    """Store the file in the landing volume. Bronze (Auto Loader) reads csv, json and parquet only,
    so Excel is stored as CSV (first sheet) and JSON Lines as one JSON array, like the AI Pipeline Builder."""
    settings = get_settings()
    data = file.file.read(settings.upload_max_bytes + 1)
    ext = file_service.validate_upload(file.filename, len(data))
    try:
        data, filename, _ = ai_plan_service.to_landing_file(data, file.filename, ext)
    except Exception as exc:  # any parse error means the file can't be used
        raise ValueError(f"Could not read the file as {ext.upper()}: {exc}") from exc
    return upload_service.save_upload(data, filename, source_name)


@router.get("")
def list_uploads(limit: int = Query(50, ge=1, le=200)):
    return upload_service.list_uploads(limit)


class DeleteRequest(BaseModel):
    confirm: str = Field(..., max_length=300)  # the file name, typed again


@router.get("/{upload_id}/delete-check")
def delete_check(upload_id: str):
    """What deleting this one file would remove, and anything that blocks it. Changes nothing."""
    return layer_delete_service.upload_delete_check(upload_id)


@router.post("/{upload_id}/delete")
def delete_upload(upload_id: str, body: DeleteRequest):
    """Deletes the file from the landing volume and its row in the upload log."""
    return layer_delete_service.delete_upload(upload_id, body.confirm)
