import json

from app.core.ai_sql_guard import check_custom_sql, rename_local_table, spark_template
from app.core.config import get_settings
from app.schemas.silver import ColumnRule, SilverConfigRequest
from app.services import databricks_service
from app.services.bronze_service import bronze_config_table
from app.services.databricks_service import quote_identifier

SAMPLE_ROWS = 20


# ---------- Names (all from settings) ----------
def silver_config_table() -> str:
    s = get_settings()
    return ".".join(
        quote_identifier(p)
        for p in (s.databricks_catalog, s.databricks_metadata_schema, s.databricks_silver_config_table)
    )


def _table(schema: str, name: str) -> str:
    return f"{get_settings().databricks_catalog}.{schema}.{name}"


def _quoted(full_name: str) -> str:
    return ".".join(quote_identifier(p) for p in full_name.split("."))


def bronze_table(source: str) -> str:
    return _table(get_settings().databricks_bronze_schema, source)


def silver_table(source: str) -> str:
    return _table(get_settings().databricks_silver_schema, source)


def quarantine_table(source: str) -> str:
    return _table(get_settings().databricks_silver_schema, f"{source}_quarantine")


# ---------- Bronze columns ----------
def bronze_columns(source: str) -> list[dict]:
    s = get_settings()
    rows = databricks_service.query_rows(
        f"""
        SELECT column_name AS name, data_type AS type
        FROM {quote_identifier(s.databricks_catalog)}.information_schema.columns
        WHERE table_schema = :schema AND table_name = :table
        ORDER BY ordinal_position
        """,
        {"schema": s.databricks_bronze_schema, "table": source},
    )
    if not rows:
        raise ValueError(f"Bronze table for '{source}' doesn't exist yet. Run the Bronze pipeline first.")
    return rows


# ---------- Compile structured rules into SQL expressions ----------
def sql_literal(value: str) -> str:
    """Safe Spark SQL string literal."""
    return "'" + value.replace("\\", "\\\\").replace("'", "\\'") + "'"


def column_expression(column: str, bronze_type: str, rule: ColumnRule | None) -> str | None:
    """SQL for one output column, or None when the column is dropped."""
    ref = f"`{column}`"
    if rule is None:
        return ref
    if rule.drop:
        return None
    expr = ref
    if rule.trim:
        expr = f"trim({expr})"
    if rule.case:
        expr = f"{rule.case}({expr})"
    if rule.value_map:
        whens = " ".join(f"WHEN {sql_literal(k)} THEN {sql_literal(v)}" for k, v in rule.value_map.items())
        expr = f"CASE {expr} {whens} ELSE {expr} END"
    if rule.cast in ("date", "timestamp") and rule.date_formats:
        fn = "try_to_date" if rule.cast == "date" else "try_to_timestamp"
        expr = "coalesce(" + ", ".join(f"{fn}({expr}, '{fmt}')" for fmt in rule.date_formats) + ")"
    elif rule.cast:
        expr = f"try_cast({expr} AS {rule.cast})"  # bad values become NULL instead of failing the run
    if rule.fill_null is not None:
        target_type = rule.cast or bronze_type
        expr = f"coalesce({expr}, try_cast({sql_literal(rule.fill_null)} AS {target_type}))"
    return f"{expr} AS `{rule.rename_to or column}`"


def compile_config(source: str, config: SilverConfigRequest) -> dict:
    bronze = bronze_columns(source)
    types = {c["name"]: c["type"] for c in bronze}
    if "_ingested_at" not in types:
        raise ValueError("Bronze table has no _ingested_at column; re-run the Bronze pipeline.")

    rules = {r.name: r for r in config.columns}
    unknown = sorted(set(rules) - set(types))
    if unknown:
        raise ValueError(f"Unknown column(s) for '{source}': {', '.join(unknown)}.")

    select_exprs, output_names = [], []
    for col in types:
        expr = column_expression(col, types[col], rules.get(col))
        if expr is not None:
            select_exprs.append(expr)
            output_names.append(rules[col].rename_to if col in rules and rules[col].rename_to else col)

    if len(set(output_names)) != len(output_names):
        raise ValueError("Two columns end up with the same name after renaming.")

    derived_names = [d.name for d in config.derived_columns]
    clash = sorted(set(derived_names) & set(output_names)) or sorted(
        {n for n in derived_names if derived_names.count(n) > 1}
    )
    if clash:
        raise ValueError(f"Derived column name(s) already used: {', '.join(clash)}.")

    final_names = set(output_names) | set(derived_names)
    missing_keys = sorted(set(config.primary_keys) - final_names)
    if missing_keys:
        raise ValueError(
            f"Primary key column(s) not in the output: {', '.join(missing_keys)} "
            "(use the new name if you renamed it, and don't drop key columns)."
        )

    # Optional custom SQL step: one SELECT that may only read `source` (the rows after all rules above)
    custom_sql = (
        check_custom_sql(config.custom_sql, get_settings().databricks_catalog, set(), {"source"})
        if config.custom_sql
        else None
    )

    return {
        "primary_keys": list(config.primary_keys),
        "columns": [r.model_dump() for r in config.columns],
        "derived_columns": [d.model_dump() for d in config.derived_columns],
        "row_filter": config.row_filter,
        "expectations": [e.model_dump() for e in config.expectations],
        "custom_sql": custom_sql,
        "custom_sql_template": spark_template(custom_sql) if custom_sql else None,  # for spark.sql(..., source=df)
        # Compiled SQL used by the pipeline (single source of truth)
        "select_exprs": select_exprs,
        "derived_exprs": [f"{d.expression} AS `{d.name}`" for d in config.derived_columns],
    }


def build_sql(source: str, compiled: dict) -> str:
    """CTE chain: cleaned -> derived -> deduped -> final. The pipeline applies the same steps."""
    select = ",\n    ".join(compiled["select_exprs"])
    derived = "".join(f",\n    {e}" for e in compiled["derived_exprs"])
    sql = (
        f"WITH cleaned AS (\n  SELECT {select}\n  FROM {_quoted(bronze_table(source))}\n),\n"
        f"derived AS (\n  SELECT *{derived}\n  FROM cleaned\n),\n"
    )
    if compiled["primary_keys"]:
        keys = ", ".join(f"`{k}`" for k in compiled["primary_keys"])
        sql += (
            "deduped AS (\n  SELECT * FROM derived\n"
            f"  QUALIFY row_number() OVER (PARTITION BY {keys} ORDER BY `_ingested_at` DESC) = 1\n),\n"
        )
    else:
        sql += "deduped AS (SELECT * FROM derived),\n"
    where = f" WHERE {compiled['row_filter']}" if compiled["row_filter"] else ""
    sql += f"final AS (SELECT * FROM deduped{where})"
    if compiled.get("custom_sql"):  # custom step runs last, on the final rows
        sql += f",\ncustom AS (\n{rename_local_table(compiled['custom_sql'], 'source', 'final')}\n)"
    return sql


# ---------- Dry run ----------
def preview(source: str, config: SilverConfigRequest) -> dict:
    source = source.lower()
    quote_identifier(source)
    compiled = compile_config(source, config)
    base = build_sql(source, compiled)
    out = "custom" if compiled.get("custom_sql") else "final"  # the CTE that holds the Silver rows

    checks = "".join(
        f", COUNT_IF(NOT coalesce(({e['condition']}), false)) AS `e{i}`"
        for i, e in enumerate(compiled["expectations"])
    )
    count_sql = (
        f"{base}\nSELECT (SELECT COUNT(*) FROM cleaned) AS total_rows,"
        f" (SELECT COUNT(*) FROM deduped) AS deduped_rows, COUNT(*) AS final_rows{checks} FROM {out}"
    )

    try:
        counts = databricks_service.query_rows(count_sql)[0]
        rows = databricks_service.query_rows(f"{base}\nSELECT * FROM {out} LIMIT {SAMPLE_ROWS}")
    except Exception as exc:  # SQL errors (bad expression, wrong type) -> 400 with the reason
        message = str(exc).split("\n")[0][:400]
        raise ValueError(f"Rule check failed: {message}") from exc

    return {
        "source_name": source,
        "select_exprs": compiled["select_exprs"],
        "derived_exprs": compiled["derived_exprs"],
        "custom_sql": compiled.get("custom_sql"),
        "total_rows": counts["total_rows"],
        "deduped_rows": counts["deduped_rows"],
        "duplicates_removed": counts["total_rows"] - counts["deduped_rows"],
        "filtered_out": counts["deduped_rows"] - counts["final_rows"],
        "final_rows": counts["final_rows"],
        "expectations": [
            {**e, "failing_rows": counts[f"e{i}"]} for i, e in enumerate(compiled["expectations"])
        ],
        "columns": list(rows[0].keys()) if rows else [],
        "rows": rows,
    }


# ---------- Save / read ----------
def _require_bronze_source(source: str) -> None:
    rows = databricks_service.query_rows(
        f"SELECT 1 FROM {bronze_config_table()} WHERE source_name = :name", {"name": source}
    )
    if not rows:
        raise ValueError(f"'{source}' is not registered for Bronze. Register it on the Bronze page first.")


def save_config(source: str, config: SilverConfigRequest) -> dict:
    source = source.lower()
    quote_identifier(source)
    _require_bronze_source(source)
    result = preview(source, config)  # validates every rule against real data before saving

    compiled = compile_config(source, config)
    record = {
        "source_name": source,
        "bronze_table": bronze_table(source),
        "target_table": silver_table(source),
        "quarantine_table": quarantine_table(source),
        "config_json": json.dumps(compiled),
    }
    databricks_service.execute_statement(
        f"""
        MERGE INTO {silver_config_table()} AS t
        USING (SELECT :source_name AS source_name, :bronze_table AS bronze_table,
                      :target_table AS target_table, :quarantine_table AS quarantine_table,
                      :config_json AS config_json) AS s
        ON t.source_name = s.source_name
        WHEN MATCHED THEN UPDATE SET
          bronze_table = s.bronze_table, target_table = s.target_table,
          quarantine_table = s.quarantine_table, config_json = s.config_json,
          enabled = true, updated_at = current_timestamp()
        WHEN NOT MATCHED THEN INSERT
          (source_name, bronze_table, target_table, quarantine_table, config_json, enabled, created_at, updated_at)
          VALUES (s.source_name, s.bronze_table, s.target_table, s.quarantine_table, s.config_json,
                  true, current_timestamp(), current_timestamp())
        """,
        record,
    )
    return {**record, "config": compiled, "preview": result}


def _row_to_config(row: dict) -> dict:
    row = dict(row)
    row["config"] = json.loads(row.pop("config_json") or "{}")
    return row


def list_configs() -> list[dict]:
    rows = databricks_service.query_rows(f"SELECT * FROM {silver_config_table()} ORDER BY source_name")
    return [_row_to_config(r) for r in rows]


def get_source(source: str) -> dict:
    source = source.lower()
    quote_identifier(source)
    saved = databricks_service.query_rows(
        f"SELECT * FROM {silver_config_table()} WHERE source_name = :name", {"name": source}
    )
    return {
        "source_name": source,
        "bronze_table": bronze_table(source),
        "bronze_columns": bronze_columns(source),
        "saved": _row_to_config(saved[0]) if saved else None,
    }