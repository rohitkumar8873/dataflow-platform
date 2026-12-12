from app.services.databricks_service import run_statements
from app.services.upload_service import uploads_table


def main():
    table = uploads_table()
    print(f"Creating {table} ...")
    run_statements([
        f"""
        CREATE TABLE IF NOT EXISTS {table} (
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
        """
    ])
    print("Done.")


if __name__ == "__main__":
    main()