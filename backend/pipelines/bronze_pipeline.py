# ruff: noqa: F821  -- `spark` is provided by the Databricks pipeline runtime
"""DataFlow generic Bronze pipeline (Lakeflow Spark Declarative Pipelines).

Reads the enabled sources from the Bronze config table and defines one streaming
table per source. Nothing source-specific is hardcoded in this file.
"""
import json
import re

from pyspark import pipelines as dp
from pyspark.sql import functions as F

CONFIG_TABLE = spark.conf.get("dataflow.bronze_config_table")
UNSAFE_CHARS = re.compile(r"[^0-9a-zA-Z_]+")


def clean_column(name: str) -> str:
    """'Unit Price ($)' -> 'unit_price' so every column is a valid Delta name."""
    cleaned = UNSAFE_CHARS.sub("_", name.strip()).strip("_").lower()
    return cleaned or "column"


def define_bronze_table(source: dict) -> None:
    options = json.loads(source["reader_options"] or "{}")

    @dp.table(
        name=source["target_table"],
        comment=f"Bronze: raw '{source['source_name']}' files from {source['landing_path']}",
        table_properties={"quality": "bronze", "dataflow.source_name": source["source_name"]},
    )
    def bronze():
        raw = (
            spark.readStream.format("cloudFiles")  # Auto Loader
            .option("cloudFiles.format", source["file_format"])
            .options(**options)
            .load(source["landing_path"])
        )
        # Audit columns: which file each row came from, and when it was loaded
        df = raw.select(
            "*",
            F.col("_metadata.file_path").alias("_source_file"),
            F.col("_metadata.file_modification_time").alias("_file_modified_at"),
            F.current_timestamp().alias("_ingested_at"),
        )
        renames = {c: clean_column(c) for c in raw.columns if not c.startswith("_") and clean_column(c) != c}
        return df.withColumnsRenamed(renames)


# One streaming table per enabled source in the metadata table
for row in spark.read.table(CONFIG_TABLE).where("enabled = true").collect():
    define_bronze_table(row.asDict())