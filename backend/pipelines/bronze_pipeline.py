# ruff: noqa: F821  -- `spark` is provided by the Databricks pipeline runtime
"""DataFlow metadata-driven pipeline (Lakeflow Spark Declarative Pipelines).

Bronze: one streaming table per enabled source in bronze_sources (Auto Loader).
Silver: one materialized view (+ optional quarantine view) per enabled row in silver_configs.
Gold:   one materialized view per enabled row in gold_configs.
Nothing source-specific is hardcoded in this file; all rules come from the metadata tables.
"""
import json
import re

from pyspark import pipelines as dp
from pyspark.sql import functions as F
from pyspark.sql.window import Window

CONFIG_TABLE = spark.conf.get("dataflow.bronze_config_table")
SILVER_CONFIG_TABLE = spark.conf.get("dataflow.silver_config_table", "")
GOLD_CONFIG_TABLE = spark.conf.get("dataflow.gold_config_table", "")
UNSAFE_CHARS = re.compile(r"[^0-9a-zA-Z_]+")


# ======================================================================
# Bronze layer (Phase 5): raw files -> streaming tables
# ======================================================================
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


for row in spark.read.table(CONFIG_TABLE).where("enabled = true").collect():
    define_bronze_table(row.asDict())


# ======================================================================
# Silver layer (Phase 6): rules from silver_configs
# The backend already compiled and dry-ran every rule; this code only applies them.
# ======================================================================
def build_silver_df(cfg: dict, compiled: dict):
    """cleaned -> derived -> deduped -> final (same steps as the backend preview)."""
    df = spark.read.table(cfg["bronze_table"]).selectExpr(*compiled["select_exprs"])
    if compiled["derived_exprs"]:
        df = df.selectExpr("*", *compiled["derived_exprs"])
    if compiled["primary_keys"]:
        latest_first = Window.partitionBy(*compiled["primary_keys"]).orderBy(F.col("_ingested_at").desc())
        df = df.withColumn("_rn", F.row_number().over(latest_first)).where("_rn = 1").drop("_rn")
    if compiled["row_filter"]:
        df = df.where(compiled["row_filter"])
    return df


def define_silver_tables(cfg: dict) -> None:
    compiled = json.loads(cfg["config_json"])
    rules = compiled["expectations"]
    # NULL counts as a failure, exactly like the preview's COUNT_IF(NOT coalesce(...))
    as_check = lambda e: f"coalesce(({e['condition']}), false)"
    warn = {e["name"]: as_check(e) for e in rules if e["action"] == "warn"}
    drop = {e["name"]: as_check(e) for e in rules if e["action"] in ("drop", "quarantine")}
    quarantine = [e for e in rules if e["action"] == "quarantine"]

    template = compiled.get("custom_sql_template")
    if template:
        # Custom SQL step: the rule-based rows become a pipeline-only view, and the SQL reads it by name
        base_view = f"{cfg['source_name']}_before_custom_sql"

        def before_custom():
            return build_silver_df(cfg, compiled)

        dp.temporary_view(name=base_view)(before_custom)

        def rows():
            return spark.sql(template.format(source=base_view))  # {source} -> view name; {{ }} -> { }
    else:

        def rows():
            return build_silver_df(cfg, compiled)

    def silver():
        return rows()

    if warn:
        silver = dp.expect_all(warn)(silver)
    if drop:
        silver = dp.expect_all_or_drop(drop)(silver)
    dp.materialized_view(
        name=cfg["target_table"],
        comment=f"Silver for {cfg['source_name']} (rules from silver_configs)",
    )(silver)

    if quarantine:
        failed_any = " OR ".join(f"NOT {as_check(e)}" for e in quarantine)

        def quarantined():
            return (
                rows()
                .where(failed_any)
                .withColumn("_quarantined_at", F.current_timestamp())
            )

        dp.materialized_view(
            name=cfg["quarantine_table"],
            comment=f"Rows of {cfg['source_name']} that failed a quarantine rule",
        )(quarantined)


if SILVER_CONFIG_TABLE:
    for row in spark.read.table(SILVER_CONFIG_TABLE).where("enabled = true").collect():
        define_silver_tables(row.asDict())


# ======================================================================
# Gold layer (Phase 7): aggregations from gold_configs
# The SQL was compiled, validated and dry-run by the backend before it was saved.
# ======================================================================
def define_gold_table(target_table: str, sql: str) -> None:
    @dp.materialized_view(name=target_table, comment="Gold aggregation built from DataFlow metadata")
    def gold():
        return spark.sql(sql)


if GOLD_CONFIG_TABLE:
    for row in spark.read.table(GOLD_CONFIG_TABLE).where("enabled = true").collect():
        define_gold_table(row["target_table"], json.loads(row["config_json"])["sql"])