from app.core.config import get_settings
from app.services.bronze_service import bronze_config_table
from app.services.databricks_service import query_rows, quote_identifier, run_statements
from app.services.upload_service import uploads_table


def metadata_table(name: str) -> str:
    """Full, quoted name of a table in the metadata schema (all parts from settings)."""
    s = get_settings()
    return ".".join(quote_identifier(p) for p in (s.databricks_catalog, s.databricks_metadata_schema, name))


def main():
    s = get_settings()
    uploads = uploads_table()
    bronze = bronze_config_table()
    silver = metadata_table(s.databricks_silver_config_table)
    gold = metadata_table(s.databricks_gold_config_table)
    dashboards = metadata_table(s.databricks_dashboard_config_table)
    print(f"Creating {uploads}, {bronze}, {silver}, {gold} and {dashboards} ...")
    run_statements([
        f"""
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
        """,
        f"""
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
        """,
        f"""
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
        """,
        f"""
        CREATE TABLE IF NOT EXISTS {gold} (
          gold_name STRING NOT NULL,
          target_table STRING NOT NULL,
          config_json STRING COMMENT 'Aggregation rules + compiled SQL',
          enabled BOOLEAN,
          created_at TIMESTAMP,
          updated_at TIMESTAMP
        ) COMMENT 'Gold aggregation definitions'
        """,
        f"""
        CREATE TABLE IF NOT EXISTS {dashboards} (
          dashboard_name STRING NOT NULL,
          config_json STRING,
          created_at TIMESTAMP,
          updated_at TIMESTAMP
        )
        COMMENT 'Saved dashboards: list of charts built from Gold tables'
        """,
    ])

    schema = ".".join(quote_identifier(p) for p in (s.databricks_catalog, s.databricks_metadata_schema))
    tables = [r["tableName"] for r in query_rows(f"SHOW TABLES IN {schema}")]
    print("Metadata tables:", ", ".join(sorted(tables)))
    print("Done.")


if __name__ == "__main__":
    main()
    
    
