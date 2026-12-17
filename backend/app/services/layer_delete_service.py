"""Delete one uploaded file, a Bronze registration, Silver rules or a Gold table definition,
with a check first and the name typed to confirm.

Only the config row goes; the pipeline drops the table itself on its next run, because it no longer defines it.
Anything built on top blocks the delete (a Gold table on a Silver source, a dashboard chart on a Gold table),
as does a running pipeline.
"""
import uuid

from databricks.sdk.errors import NotFound

from app.core.config import get_settings
from app.services import (
    bronze_service, cross_catalog_service, dashboard_service, databricks_service, gold_service, silver_service, source_service,
)
from app.services.databricks_service import quote_identifier
from app.services.upload_service import uploads_table


def _name(value: str) -> str:
    quote_identifier(value)
    return value.lower()


def _confirmed(typed: str, name: str) -> None:
    if (typed or "").strip().lower() != name:
        raise ValueError(f"Type '{name}' to confirm.")


def _busy(blockers: list[str]) -> list[str]:
    if source_service._pipeline_busy():
        blockers.append("The pipeline is running. Wait until it finishes, then delete.")
    return blockers


def gold_built_on(source: str) -> list[str]:
    return [g["gold_name"] for g in gold_service.list_configs()
            if source in gold_service.local_sources(g.get("config") or {})]


def silver_delete_check(source_name: str) -> dict:
    """What deleting the Silver rules would remove, and what blocks it. Changes nothing."""
    source = _name(source_name)
    saved = any(c["source_name"] == source for c in silver_service.list_configs())
    if not saved:
        raise ValueError(f"'{source}' has no saved Silver rules.")
    blockers = [f"Gold table '{g}' is built from it. Delete it on the Gold page first." for g in gold_built_on(source)]
    blockers += [f"Gold table '{r}' in another catalog reads it. Delete it there first (switch catalog at the top)."
                 for r in cross_catalog_service.readers_of(source)]
    return {"source_name": source, "silver_table": silver_service.silver_table(source),
            "quarantine_table": silver_service.quarantine_table(source), "blockers": _busy(blockers)}


def delete_silver(source_name: str, confirm: str) -> dict:
    check = silver_delete_check(source_name)
    _confirmed(confirm, check["source_name"])
    if check["blockers"]:
        raise ValueError(" ".join(check["blockers"]))
    databricks_service.execute_statement(
        f"DELETE FROM {silver_service.silver_config_table()} WHERE source_name = :name", {"name": check["source_name"]})
    return {**check, "deleted": True,
            "note": f"{check['silver_table']} and its quarantine table are removed the next time the pipeline runs."}


def gold_delete_check(gold_name: str) -> dict:
    name = _name(gold_name)
    gold_service.get_config(name)  # clear error when there is none
    blockers = [f"Dashboard '{d['dashboard_name']}' has a chart on it. Remove the chart or the dashboard first."
                for d in dashboard_service.list_dashboards()
                if any(c.get("table") == name for c in d.get("charts") or [])]
    return {"gold_name": name, "gold_table": gold_service.gold_table(name), "blockers": _busy(blockers)}


def delete_gold(gold_name: str, confirm: str) -> dict:
    check = gold_delete_check(gold_name)
    _confirmed(confirm, check["gold_name"])
    if check["blockers"]:
        raise ValueError(" ".join(check["blockers"]))
    config = gold_service.get_config(check["gold_name"]).get("config")
    databricks_service.execute_statement(
        f"DELETE FROM {gold_service.gold_config_table()} WHERE gold_name = :name", {"name": check["gold_name"]})
    cross_catalog_service.sync(check["gold_name"], config, None)  # other catalogs no longer wait for it
    return {**check, "deleted": True, "note": f"{check['gold_table']} is removed the next time the pipeline runs."}


# ---------- One uploaded file ----------
def _upload_row(upload_id: str) -> dict:
    try:
        uid = str(uuid.UUID(str(upload_id)))
    except ValueError:
        raise ValueError("That is not an upload id.") from None
    rows = databricks_service.query_rows(
        f"SELECT upload_id, source_name, original_filename, stored_path, size_bytes FROM {uploads_table()} "
        "WHERE upload_id = :id", {"id": uid})
    if not rows:
        raise ValueError("That upload is no longer in the upload log.")
    return rows[0]


def upload_delete_check(upload_id: str) -> dict:
    """What deleting one uploaded file would remove, and what blocks it. Changes nothing."""
    row = _upload_row(upload_id)
    source = row["source_name"]
    others = databricks_service.query_rows(
        f"SELECT COUNT(*) AS n FROM {uploads_table()} WHERE source_name = :name AND upload_id <> :id",
        {"name": source, "id": row["upload_id"]})[0]
    bronze = databricks_service.query_rows(
        f"SELECT target_table FROM {bronze_service.bronze_config_table()} WHERE source_name = :name", {"name": source})
    blockers = []
    if not int(others["n"] or 0):
        blockers.append(f"It is the only file of '{source}'. Delete the whole source on the Data Sources page instead.")
    if not str(row["stored_path"]).startswith(get_settings().landing_volume_path.rstrip("/") + "/"):
        blockers.append("The file is outside the landing volume, so it can't be deleted here.")
    return {"upload_id": row["upload_id"], "source_name": source, "original_filename": row["original_filename"],
            "stored_path": row["stored_path"], "size_bytes": int(row["size_bytes"] or 0),
            "other_files": int(others["n"] or 0), "bronze_table": bronze[0]["target_table"] if bronze else None,
            "blockers": _busy(blockers)}


def delete_upload(upload_id: str, confirm: str) -> dict:
    check = upload_delete_check(upload_id)
    _confirmed(confirm, check["original_filename"].lower())
    if check["blockers"]:
        raise ValueError(" ".join(check["blockers"]))
    try:
        databricks_service.get_workspace_client().files.delete(check["stored_path"])
    except NotFound:
        pass  # already gone from the volume: still clear the log row
    databricks_service.execute_statement(
        f"DELETE FROM {uploads_table()} WHERE upload_id = :id", {"id": check["upload_id"]})
    note = (f"Rows this file already loaded into {check['bronze_table']} stay until you run the pipeline with "
            "Full refresh on the Bronze page." if check["bronze_table"] else "")
    return {**check, "deleted": True, "note": note}


# ---------- A Bronze registration ----------
def bronze_delete_check(source_name: str) -> dict:
    """What removing a source from Bronze would remove, and what blocks it. Changes nothing."""
    source = _name(source_name)
    rows = databricks_service.query_rows(
        f"SELECT target_table FROM {bronze_service.bronze_config_table()} WHERE source_name = :name", {"name": source})
    if not rows:
        raise ValueError(f"'{source}' is not registered in Bronze.")
    blockers = []
    if any(c["source_name"] == source for c in silver_service.list_configs()):
        blockers.append(f"Silver rules for '{source}' read it. Delete them on the Silver page first.")
    return {"source_name": source, "bronze_table": rows[0]["target_table"], "blockers": _busy(blockers)}


def delete_bronze(source_name: str, confirm: str) -> dict:
    check = bronze_delete_check(source_name)
    _confirmed(confirm, check["source_name"])
    if check["blockers"]:
        raise ValueError(" ".join(check["blockers"]))
    databricks_service.execute_statement(
        f"DELETE FROM {bronze_service.bronze_config_table()} WHERE source_name = :name", {"name": check["source_name"]})
    return {**check, "deleted": True,
            "note": (f"{check['bronze_table']} is removed the next time the pipeline runs. "
                     "The uploaded files stay, so you can register it again.")}
