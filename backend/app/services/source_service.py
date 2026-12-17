import json

from databricks.sdk.errors import NotFound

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

# ---------- Deleting a source (with a check first, and the name typed again to confirm) ----------
MAX_FILES_TO_DELETE = 5000


def _landing_dir(source_name: str) -> str:
    from app.core.config import get_settings

    return f"{get_settings().landing_volume_path}/{source_name}"


def _walk(client, directory: str) -> tuple[list[str], list[str]]:
    """Every file and folder under directory, deepest folders last-in-list first when reversed."""
    files, folders, stack = [], [], [directory]
    while stack:
        current = stack.pop()
        folders.append(current)
        try:
            entries = list(client.files.list_directory_contents(current))
        except NotFound:
            continue
        for entry in entries:
            path = entry.path.rstrip("/")
            (stack if entry.is_directory else files).append(path)
            if len(files) > MAX_FILES_TO_DELETE:
                raise ValueError(f"'{directory}' holds more than {MAX_FILES_TO_DELETE} files. Delete it in Databricks instead.")
    return files, folders


def _blockers(name: str) -> list[str]:
    from app.services import gold_service, silver_service

    found = []
    if any(c["source_name"] == name for c in silver_service.list_configs()):
        found.append(f"Silver rules for '{name}'. Delete them on the Silver page first.")
    for g in gold_service.list_configs():
        cfg = g.get("config") or {}
        if name in gold_service.local_sources(cfg):
            found.append(f"Gold table '{g['gold_name']}' is built from '{name}'. Delete it on the Gold page first.")
    return found


def _pipeline_busy() -> bool:
    from app.services import pipeline_service

    try:
        return bool((pipeline_service.get_bronze_status().get("update") or {}).get("is_active"))
    except Exception:  # no pipeline yet, or it can't be read: nothing is running that we know of
        return False


def delete_check(source_name: str) -> dict:
    """What deleting would remove, and anything that blocks it. Changes nothing."""
    from app.services import bronze_service

    quote_identifier(source_name)
    name = source_name.lower()
    uploads = databricks_service.query_rows(
        f"SELECT COUNT(*) AS n, COALESCE(SUM(size_bytes), 0) AS bytes FROM {uploads_table()} WHERE source_name = :name",
        {"name": name},
    )[0]
    bronze = databricks_service.query_rows(
        f"SELECT target_table FROM {bronze_service.bronze_config_table()} WHERE source_name = :name", {"name": name}
    )
    blockers = _blockers(name)
    if _pipeline_busy():
        blockers.append("The pipeline is running. Wait until it finishes, then delete.")
    return {
        "source_name": name,
        "files": int(uploads["n"] or 0),
        "bytes": int(uploads["bytes"] or 0),
        "landing_dir": _landing_dir(name),
        "bronze_table": bronze[0]["target_table"] if bronze else None,
        "blockers": blockers,
    }


def delete_source(source_name: str, confirm: str) -> dict:
    from app.services import api_source_service, bronze_service

    check = delete_check(source_name)
    name = check["source_name"]
    if (confirm or "").strip().lower() != name:
        raise ValueError(f"Type the source name '{name}' to confirm.")
    if check["blockers"]:
        raise ValueError(" ".join(check["blockers"]))
    if not check["files"] and not check["bronze_table"]:
        raise ValueError(f"There is no source named '{name}'.")

    client = databricks_service.get_workspace_client()
    files, folders = _walk(client, check["landing_dir"])
    for path in files:
        client.files.delete(path)
    for folder in reversed(folders):  # children before parents
        try:
            client.files.delete_directory(folder)
        except NotFound:
            pass
    databricks_service.execute_statement(f"DELETE FROM {uploads_table()} WHERE source_name = :name", {"name": name})
    databricks_service.execute_statement(
        f"DELETE FROM {bronze_service.bronze_config_table()} WHERE source_name = :name", {"name": name}
    )
    api_source_service.delete_key(name)  # a saved API key for this source, if any
    from app.services import api_saved_service

    api_saved_service.remove(name, missing_ok=True)  # saved API settings, and its task in the scheduled job
    from app.services import db_source_service

    db_source_service.remove(name, missing_ok=True)  # saved database settings and its login in the secret scope
    return {**check, "deleted_files": len(files), "blockers": [],
            "note": (f"{check['bronze_table']} is removed the next time the pipeline runs." if check["bronze_table"] else "")}
