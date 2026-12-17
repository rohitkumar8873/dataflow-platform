"""Delete Silver rules or a Gold table definition, with a check first and the name typed to confirm.

Only the config row goes; the pipeline drops the table itself on its next run, because it no longer defines it.
Anything built on top blocks the delete (a Gold table on a Silver source, a dashboard chart on a Gold table),
as does a running pipeline.
"""
from app.services import (
    cross_catalog_service, dashboard_service, databricks_service, gold_service, silver_service, source_service,
)
from app.services.databricks_service import quote_identifier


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
