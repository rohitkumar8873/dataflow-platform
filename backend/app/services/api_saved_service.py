"""Saved API sources: an API's settings kept in <catalog>.metadata.api_sources so it can be fetched again,
by hand ("Run now") or at the start of every scheduled pipeline run.

Each saved source keeps the plan that worked (records path, layout, extra values), so scheduled runs don't
depend on the AI. With an incremental column, a run lands only rows newer than the last run's watermark.
The API key stays in the Databricks secret scope; this table never holds it.
"""
import json

from app.core.config import get_settings
from app.services import api_notebook_service, databricks_service
from app.services.databricks_service import quote_identifier

MAX_SAVED = 20  # each one is a task in the scheduled job


def saved_table() -> str:
    s = get_settings()
    return ".".join(quote_identifier(p) for p in (s.databricks_catalog, s.databricks_metadata_schema, "api_sources"))


def _ensure_table() -> None:
    databricks_service.execute_statement(
        f"""CREATE TABLE IF NOT EXISTS {saved_table()} (
              source_name STRING, url STRING, records_path STRING, layout STRING, keep_json STRING,
              auth_header STRING, incremental_column STRING, on_schedule BOOLEAN,
              last_watermark STRING, last_rows BIGINT, last_fetched_at TIMESTAMP,
              created_at TIMESTAMP, updated_at TIMESTAMP)"""
    )


def _row(row: dict) -> dict:
    row = dict(row)
    try:
        row["keep"] = json.loads(row.pop("keep_json") or "[]")
    except ValueError:
        row["keep"] = []
    row["on_schedule"] = bool(row.get("on_schedule"))
    return row


def list_saved() -> list[dict]:
    _ensure_table()
    return [_row(r) for r in databricks_service.query_rows(f"SELECT * FROM {saved_table()} ORDER BY source_name")]


def get_saved(source_name: str) -> dict:
    quote_identifier(source_name)
    _ensure_table()
    rows = databricks_service.query_rows(f"SELECT * FROM {saved_table()} WHERE source_name = :name",
                                         {"name": source_name.lower()})
    if not rows:
        raise ValueError(f"'{source_name}' is not a saved API source. Save it first.")
    return _row(rows[0])


def _resync() -> None:
    from app.services import schedule_service  # late import: the schedule builds its tasks from this table

    schedule_service.resync()


def save(source_name: str, url: str, records_path: str = "", layout: str = "auto", keep: list[str] | None = None,
         auth_header: str = "Authorization", incremental_column: str = "", on_schedule: bool = True) -> dict:
    p = api_notebook_service.notebook_params(source_name, url, records_path, layout, keep, auth_header,
                                             incremental_column=incremental_column)
    _ensure_table()
    name = p["source_name"]
    existing = databricks_service.query_rows(f"SELECT incremental_column FROM {saved_table()} WHERE source_name = :name",
                                             {"name": name})
    if not existing and len(list_saved()) >= MAX_SAVED:
        raise ValueError(f"Up to {MAX_SAVED} API sources can be saved. Remove one first.")
    record = {"name": name, "url": p["url"], "path": p["records_path"], "layout": p["layout"],
              "keep": json.dumps([k for k in p["keep"].split(",") if k]), "header": p["auth_header"],
              "inc": p["incremental_column"], "on": bool(on_schedule)}
    databricks_service.execute_statement(
        f"""MERGE INTO {saved_table()} AS t
            USING (SELECT :name AS source_name) AS s ON t.source_name = s.source_name
            WHEN MATCHED THEN UPDATE SET url = :url, records_path = :path, layout = :layout, keep_json = :keep,
              auth_header = :header, on_schedule = :on, updated_at = current_timestamp(),
              last_watermark = CASE WHEN t.incremental_column = :inc THEN t.last_watermark ELSE NULL END,
              incremental_column = :inc
            WHEN NOT MATCHED THEN INSERT (source_name, url, records_path, layout, keep_json, auth_header,
              incremental_column, on_schedule, created_at, updated_at)
              VALUES (:name, :url, :path, :layout, :keep, :header, :inc, :on, current_timestamp(), current_timestamp())""",
        record,
    )
    _resync()
    return get_saved(name)


def set_on_schedule(source_name: str, on_schedule: bool) -> dict:
    name = get_saved(source_name)["source_name"]
    databricks_service.execute_statement(
        f"UPDATE {saved_table()} SET on_schedule = :on, updated_at = current_timestamp() WHERE source_name = :name",
        {"on": bool(on_schedule), "name": name},
    )
    _resync()
    return get_saved(name)


def reset_watermark(source_name: str) -> dict:
    """The next run fetches everything again (use after deleting the data, or to reload)."""
    name = get_saved(source_name)["source_name"]
    databricks_service.execute_statement(
        f"UPDATE {saved_table()} SET last_watermark = NULL, updated_at = current_timestamp() WHERE source_name = :name",
        {"name": name},
    )
    return get_saved(name)


def remove(source_name: str, missing_ok: bool = False) -> dict:
    """Forgets the saved settings. The landed data and tables stay."""
    quote_identifier(source_name)
    name = source_name.lower()
    try:
        _ensure_table()
        databricks_service.execute_statement(f"DELETE FROM {saved_table()} WHERE source_name = :name", {"name": name})
    except Exception:
        if not missing_ok:
            raise
    _resync()
    return {"source_name": name, "removed": True}


def run_now(source_name: str, run_pipeline: bool = True) -> dict:
    cfg = get_saved(source_name)
    return api_notebook_service.start_run(
        cfg["source_name"], cfg["url"], cfg["records_path"] or "", cfg["layout"] or "auto", cfg["keep"],
        cfg["auth_header"] or "Authorization", use_ai=not cfg["records_path"], run_pipeline=run_pipeline,
        incremental_column=cfg["incremental_column"] or "",
    )


def scheduled_params() -> list[dict]:
    """Notebook parameters for every saved source that refreshes before scheduled pipeline runs."""
    try:
        saved = list_saved()
    except Exception:  # no metadata schema yet, or the warehouse is down: schedule the pipeline alone
        return []
    out = []
    for cfg in saved:
        if not cfg["on_schedule"]:
            continue
        out.append(api_notebook_service.notebook_params(
            cfg["source_name"], cfg["url"], cfg["records_path"] or "", cfg["layout"] or "auto", cfg["keep"],
            cfg["auth_header"] or "Authorization", use_ai=not cfg["records_path"], run_pipeline=False,
            incremental_column=cfg["incremental_column"] or ""))
    return out
