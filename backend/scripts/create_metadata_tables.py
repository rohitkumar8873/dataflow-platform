from app.services.bronze_service import bronze_config_table
from app.services.databricks_service import run_statements
from app.services.upload_service import uploads_table


def main():
    uploads = uploads_table()
    bronze = bronze_config_table()
    print(f"Creating {uploads} and {bronze} ...")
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
    ])
    print("Done.")


if __name__ == "__main__":
    main()