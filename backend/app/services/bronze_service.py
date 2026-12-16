import json

from app.core.config import get_settings
from app.services import databricks_service
from app.services.databricks_service import quote_identifier
from app.services.upload_service import uploads_table

# Auto Loader reader options per file format (defaults; each source can override them)
DEFAULT_READER_OPTIONS = {
    "csv": {"header": "true", "cloudFiles.inferColumnTypes": "true"},
    "json": {"multiLine": "true", "cloudFiles.inferColumnTypes": "true"},
    "parquet": {},
}


def bronze_config_table() -> str:
    s = get_settings()
    return ".".join(
        quote_identifier(part)
        for part in (s.databricks_catalog, s.databricks_metadata_schema, s.databricks_bronze_config_table)
    )


def target_table_name(source_name: str) -> str:
    s = get_settings()
    return f"{s.databricks_catalog}.{s.databricks_bronze_schema}.{source_name}"


def _parse_options(raw: str | None) -> dict:
    try:
        return json.loads(raw) if raw else {}
    except json.JSONDecodeError:
        return {}


def register_source(source_name: str, reader_options: dict[str, str] | None = None) -> dict:
    quote_identifier(source_name)
    name = source_name.lower()

    latest = databricks_service.query_rows(
        f"""
        SELECT MAX_BY(file_type, uploaded_at) AS file_type, COUNT(*) AS files
        FROM {uploads_table()}
        WHERE source_name = :name
        """,
        {"name": name},
    )[0]
    if not latest["files"]:
        raise ValueError(f"No uploaded files found for source '{name}'. Upload a file first.")

    file_format = latest["file_type"]
    if file_format == "xlsx":
        raise ValueError(
            f"'{name}' was uploaded as Excel before uploads were converted. Upload the file again on File Upload "
            "under a new source name: Excel is now stored as CSV, which Bronze can ingest."
        )
    if file_format not in DEFAULT_READER_OPTIONS:
        supported = ", ".join(DEFAULT_READER_OPTIONS)
        raise ValueError(f"'.{file_format}' files can't be ingested to Bronze yet. Supported: {supported}.")

    options = {**DEFAULT_READER_OPTIONS[file_format], **(reader_options or {})}
    s = get_settings()
    record = {
        "source_name": name,
        "file_format": file_format,
        "landing_path": f"{s.landing_volume_path}/{name}/",
        "target_table": target_table_name(name),
        "reader_options": json.dumps(options),
    }
    # MERGE = insert if new, update if the source is already registered (safe to repeat)
    databricks_service.execute_statement(
        f"""
        MERGE INTO {bronze_config_table()} AS t
        USING (SELECT :source_name AS source_name, :file_format AS file_format,
                      :landing_path AS landing_path, :target_table AS target_table,
                      :reader_options AS reader_options) AS s
        ON t.source_name = s.source_name
        WHEN MATCHED THEN UPDATE SET
          file_format = s.file_format, landing_path = s.landing_path, target_table = s.target_table,
          reader_options = s.reader_options, enabled = true, updated_at = current_timestamp()
        WHEN NOT MATCHED THEN INSERT
          (source_name, file_format, landing_path, target_table, reader_options, enabled, created_at, updated_at)
          VALUES (s.source_name, s.file_format, s.landing_path, s.target_table, s.reader_options,
                  true, current_timestamp(), current_timestamp())
        """,
        record,
    )
    return {**record, "reader_options": options, "enabled": True}


def list_sources() -> list[dict]:
    rows = databricks_service.query_rows(
        f"SELECT * FROM {bronze_config_table()} ORDER BY source_name"
    )
    for row in rows:
        row["reader_options"] = _parse_options(row["reader_options"])
    return rows


def set_enabled(source_name: str, enabled: bool) -> dict:
    quote_identifier(source_name)
    databricks_service.execute_statement(
        f"""
        UPDATE {bronze_config_table()}
        SET enabled = :enabled, updated_at = current_timestamp()
        WHERE source_name = :name
        """,
        {"enabled": enabled, "name": source_name.lower()},
    )
    return {"source_name": source_name.lower(), "enabled": enabled}

def preview_table(source_name: str, limit: int = 50) -> dict:
    quote_identifier(source_name)
    name = source_name.lower()
    s = get_settings()
    table = ".".join(quote_identifier(p) for p in (s.databricks_catalog, s.databricks_bronze_schema, name))
    try:
        count = databricks_service.query_rows(f"SELECT COUNT(*) AS row_count FROM {table}")[0]["row_count"]
        rows = databricks_service.query_rows(
            f"SELECT * FROM {table} ORDER BY _ingested_at DESC LIMIT {int(limit)}"
        )
    except Exception as exc:
        if "TABLE_OR_VIEW_NOT_FOUND" in str(exc):
            raise ValueError(f"Bronze table for '{name}' doesn't exist yet. Run the pipeline first.") from exc
        raise
    return {
        "table": target_table_name(name),
        "row_count": count,
        "columns": list(rows[0].keys()) if rows else [],
        "rows": rows,
    }