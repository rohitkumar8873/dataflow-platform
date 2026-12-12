import json

from app.services import databricks_service
from app.services.databricks_service import quote_identifier
from app.services.upload_service import uploads_table


def _parse_schema(raw: str | None) -> list[dict]:
    try:
        return json.loads(raw) if raw else []
    except json.JSONDecodeError:
        return []


def list_sources() -> list[dict]:
    """One row per source, built from the upload audit table."""
    rows = databricks_service.query_rows(
        f"""
        SELECT source_name,
               COUNT(*)                           AS file_count,
               SUM(size_bytes)                    AS total_bytes,
               MAX(uploaded_at)                   AS last_uploaded_at,
               MAX_BY(file_type, uploaded_at)     AS latest_file_type,
               MAX_BY(column_schema, uploaded_at) AS latest_schema
        FROM {uploads_table()}
        GROUP BY source_name
        ORDER BY last_uploaded_at DESC
        """
    )
    for row in rows:
        row["columns"] = _parse_schema(row.pop("latest_schema"))
    return rows


def list_source_files(source_name: str, limit: int = 100) -> list[dict]:
    quote_identifier(source_name)  # validates the name (400 if unsafe)
    return databricks_service.query_rows(
        f"""
        SELECT upload_id, original_filename, stored_path, file_type, size_bytes, uploaded_at, status
        FROM {uploads_table()}
        WHERE source_name = :source_name
        ORDER BY uploaded_at DESC
        LIMIT {int(limit)}
        """,
        {"source_name": source_name.lower()},
    )