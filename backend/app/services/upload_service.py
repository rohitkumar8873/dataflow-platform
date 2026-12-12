import io
import json
import uuid
from datetime import datetime, timezone

from app.core.config import get_settings
from app.services import databricks_service, file_service
from app.services.databricks_service import quote_identifier


def uploads_table() -> str:
    """Fully-qualified audit table name, built from settings (no hardcoding)."""
    s = get_settings()
    return ".".join(
        quote_identifier(part)
        for part in (s.databricks_catalog, s.databricks_metadata_schema, s.databricks_uploads_table)
    )

def build_landing_dir(source_name: str, now: datetime) -> str:
    quote_identifier(source_name)  # raises ValueError if the name is unsafe
    s = get_settings()
    return f"{s.landing_volume_path}/{source_name.lower()}/{now:%Y/%m/%d}"


def save_upload(data: bytes, original_filename: str, source_name: str) -> dict:
    ext = file_service.validate_upload(original_filename, len(data))
    preview = file_service.build_preview(data, ext)  # proves the file is readable before storing

    now = datetime.now(timezone.utc)
    directory = build_landing_dir(source_name, now)
    stored_path = f"{directory}/{now:%H%M%S}_{file_service.sanitize_filename(original_filename)}"

    client = databricks_service.get_workspace_client()
    client.files.create_directory(directory)  # lesson from Phase 3: cp/upload won't create folders
    client.files.upload(stored_path, io.BytesIO(data), overwrite=False)

    record = {
        "upload_id": str(uuid.uuid4()),
        "source_name": source_name.lower(),
        "original_filename": original_filename,
        "stored_path": stored_path,
        "file_type": ext,
        "size_bytes": len(data),
        "column_schema": json.dumps(preview["columns"]),
        "uploaded_by": "local_user",  # replaced by the signed-in user when auth is added
        "status": "LANDED",
    }
    databricks_service.execute_statement(
        f"""
        INSERT INTO {uploads_table()}
          (upload_id, source_name, original_filename, stored_path, file_type,
           size_bytes, column_schema, uploaded_by, uploaded_at, status)
        VALUES
          (:upload_id, :source_name, :original_filename, :stored_path, :file_type,
           :size_bytes, :column_schema, :uploaded_by, current_timestamp(), :status)
        """,
        record,
    )
    return {**record, "columns": preview["columns"], "uploaded_at": now.isoformat()}


def list_uploads(limit: int) -> dict:
    return databricks_service.run_query(
        f"""
        SELECT upload_id, source_name, original_filename, stored_path, file_type,
               size_bytes, uploaded_by, uploaded_at, status
        FROM {uploads_table()}
        ORDER BY uploaded_at DESC
        LIMIT {int(limit)}
        """
    )