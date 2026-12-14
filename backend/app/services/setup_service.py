"""Set up a Databricks workspace for DataFlow: catalog, schemas, landing volume, metadata tables, pipeline.

The one source of truth for the setup SQL (scripts/setup_databricks.py and create_metadata_tables.py call it).
Every statement uses IF NOT EXISTS, so running it again is safe. Every name comes from settings.
It works on whichever workspace the request uses: the server's own, or a connected user's.
"""
from databricks.sdk.errors import NotFound

from app.core.config import get_settings
from app.services import databricks_service as dbx
from app.services import pipeline_service
from app.services.bronze_service import bronze_config_table
from app.services.databricks_service import quote_identifier as q
from app.services.upload_service import uploads_table

LABELS = {
    "catalog": "Catalog",
    "schemas": "Schemas (landing, bronze, silver, gold, metadata)",
    "volume": "Landing volume for uploaded files",
    "tables": "Metadata tables (uploads and Bronze/Silver/Gold/dashboard configs)",
    "pipeline": "Bronze → Silver → Gold pipeline",
}


def metadata_table(name: str) -> str:
    """Full, quoted name of a table in the metadata schema (all parts from settings)."""
    s = get_settings()
    return ".".join(q(p) for p in (s.databricks_catalog, s.databricks_metadata_schema, name))


def _table_ddl() -> list[tuple[str, str]]:
    """(full table name, CREATE statement) for every metadata table."""
    s = get_settings()
    uploads = uploads_table()
    bronze = bronze_config_table()
    silver = metadata_table(s.databricks_silver_config_table)
    gold = metadata_table(s.databricks_gold_config_table)
    dashboards = metadata_table(s.databricks_dashboard_config_table)
    return [
        (uploads, f"""
        CREATE TABLE IF NOT EXISTS {uploads} (
          upload_id STRING NOT NULL,
          source_name STRING NOT NULL,
          original_filename STRING,
          stored_path STRING NOT NULL,
          file_type STRING,
          size_bytes BIGINT,
          column_schema STRING COMMENT 'JSON list of detected columns and types',
          uploaded_by STRING,
          uploaded_at TIMESTAMP,
          status STRING
        ) COMMENT 'One row per file uploaded through DataFlow'
        """),
        (bronze, f"""
        CREATE TABLE IF NOT EXISTS {bronze} (
          source_name STRING NOT NULL,
          file_format STRING NOT NULL,
          landing_path STRING NOT NULL,
          target_table STRING NOT NULL,
          reader_options STRING COMMENT 'JSON map of Auto Loader options',
          enabled BOOLEAN,
          created_at TIMESTAMP,
          updated_at TIMESTAMP
        ) COMMENT 'Which sources the Bronze pipeline ingests, and how'
        """),
        (silver, f"""
        CREATE TABLE IF NOT EXISTS {silver} (
          source_name STRING NOT NULL,
          bronze_table STRING NOT NULL,
          target_table STRING NOT NULL,
          quarantine_table STRING NOT NULL,
          config_json STRING COMMENT 'Rules + compiled select expressions',
          enabled BOOLEAN,
          created_at TIMESTAMP,
          updated_at TIMESTAMP
        ) COMMENT 'Silver cleaning rules per source'
        """),
        (gold, f"""
        CREATE TABLE IF NOT EXISTS {gold} (
          gold_name STRING NOT NULL,
          target_table STRING NOT NULL,
          config_json STRING COMMENT 'Aggregation rules + compiled SQL',
          enabled BOOLEAN,
          created_at TIMESTAMP,
          updated_at TIMESTAMP
        ) COMMENT 'Gold aggregation definitions'
        """),
        (dashboards, f"""
        CREATE TABLE IF NOT EXISTS {dashboards} (
          dashboard_name STRING NOT NULL,
          config_json STRING,
          created_at TIMESTAMP,
          updated_at TIMESTAMP
        ) COMMENT 'Saved dashboards: list of charts built from Gold tables'
        """),
    ]


def plan() -> list[dict]:
    """The SQL steps in order. Each later step needs the earlier ones."""
    s = get_settings()
    c = s.databricks_catalog
    return [
        {"step": "catalog", "statements": [
            f"CREATE CATALOG IF NOT EXISTS {q(c)} COMMENT 'DataFlow self-service data platform'"]},
        {"step": "schemas", "statements": [
            f"CREATE SCHEMA IF NOT EXISTS {q(c)}.{q(name)} COMMENT '{description}'"
            for name, description in s.databricks_schemas.items()]},
        {"step": "volume", "statements": [
            f"CREATE VOLUME IF NOT EXISTS {q(c)}.{q(s.databricks_landing_schema)}.{q(s.databricks_landing_volume)} "
            "COMMENT 'Raw files uploaded through the DataFlow UI'"]},
        {"step": "tables", "statements": [ddl for _, ddl in _table_ddl()]},
    ]


def _short(error: Exception) -> str:
    lines = str(error).strip().splitlines()
    return (lines[0] if lines else type(error).__name__)[:300]


def run_setup(steps: set[str] | None = None, deploy: bool = True) -> dict:
    """Runs the steps (all, or only `steps`) and then deploys the pipeline. Stops at the first failure."""
    results = []
    for step in plan():
        if steps is not None and step["step"] not in steps:
            continue
        try:
            dbx.run_statements(step["statements"])
            results.append({"step": step["step"], "label": LABELS[step["step"]], "status": "done"})
        except Exception as error:  # noqa: BLE001 - reported to the user step by step
            results.append({"step": step["step"], "label": LABELS[step["step"]], "status": "failed", "error": _short(error)})
            return {"ok": False, "steps": results}
    if deploy:
        try:
            action = pipeline_service.deploy_bronze_pipeline().get("action", "deployed")
            results.append({"step": "pipeline", "label": LABELS["pipeline"], "status": "done", "detail": action})
        except Exception as error:  # noqa: BLE001
            results.append({"step": "pipeline", "label": LABELS["pipeline"], "status": "failed", "error": _short(error)})
            return {"ok": False, "steps": results}
    return {"ok": True, "steps": results}


def _exists(read) -> bool:
    try:
        read()
        return True
    except NotFound:
        return False


def _parts(full_name: str) -> list[str]:
    return [p.strip("`") for p in full_name.split(".")]


def setup_status() -> dict:
    """What already exists. Uses the Databricks API (no SQL warehouse), so it is cheap to call."""
    s = get_settings()
    w = dbx.get_workspace_client()
    c = s.databricks_catalog
    items = []

    has_catalog = _exists(lambda: w.catalogs.get(c))
    items.append({"step": "catalog", "missing": [] if has_catalog else [c]})

    schemas = {x.name for x in w.schemas.list(catalog_name=c)} if has_catalog else set()
    items.append({"step": "schemas", "missing": [n for n in s.databricks_schemas if n not in schemas]})

    volume = f"{c}.{s.databricks_landing_schema}.{s.databricks_landing_volume}"
    has_volume = s.databricks_landing_schema in schemas and _exists(lambda: w.volumes.read(volume))
    items.append({"step": "volume", "missing": [] if has_volume else [volume]})

    existing: dict[str, set[str]] = {}
    missing_tables = []
    for full_name, _ in _table_ddl():
        catalog, schema, table = _parts(full_name)
        if schema not in existing:
            existing[schema] = (
                {t.name for t in w.tables.list(catalog_name=catalog, schema_name=schema)} if schema in schemas else set()
            )
        if table not in existing[schema]:
            missing_tables.append(f"{schema}.{table}")
    items.append({"step": "tables", "missing": missing_tables})

    has_pipeline = bool(pipeline_service.find_pipeline_id(s.databricks_bronze_pipeline_name))
    items.append({"step": "pipeline", "missing": [] if has_pipeline else [s.databricks_bronze_pipeline_name]})

    for item in items:
        item["label"] = LABELS[item["step"]]
        item["ok"] = not item["missing"]
    return {"ready": all(i["ok"] for i in items), "catalog": c, "items": items}
