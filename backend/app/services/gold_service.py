import json

from databricks.sdk.errors import NotFound

from app.core.ai_sql_guard import check_custom_sql
from app.core.config import get_settings
from app.schemas.gold import GoldConfigRequest
from app.services import databricks_service
from app.services.databricks_service import quote_identifier
from app.services.silver_service import _quoted, _table, silver_table

SAMPLE_ROWS = 20


# ---------- Names (all from settings) ----------
def gold_config_table() -> str:
    s = get_settings()
    return ".".join(
        quote_identifier(p) for p in (s.databricks_catalog, s.databricks_metadata_schema, s.databricks_gold_config_table)
    )


def gold_table(name: str) -> str:
    return _table(get_settings().databricks_gold_schema, name)


# ---------- Silver columns (from Unity Catalog) ----------
def silver_columns(source: str) -> dict[str, str]:
    """Returns {column_name: type} for a Silver table, in table order."""
    try:
        info = databricks_service.get_workspace_client().tables.get(silver_table(source))
    except NotFound as exc:
        raise ValueError(
            f"Silver table for '{source}' doesn't exist yet. Save its Silver rules and run the pipeline first."
        ) from exc
    columns = sorted(info.columns or [], key=lambda c: c.position or 0)
    return {c.name.lower(): c.type_text for c in columns}

# ---------- Compile a Gold config into one SELECT ----------
AGG_SQL = {
    "sum": "sum({col})",
    "count": "count({col})",
    "count_distinct": "count(DISTINCT {col})",
    "avg": "avg({col})",
    "min": "min({col})",
    "max": "max({col})",
}
NUMERIC_ONLY = {"sum", "avg"}
NUMERIC_TYPES = ("tinyint", "smallint", "int", "bigint", "float", "double", "decimal")


def compile_config(config: GoldConfigRequest) -> dict:
    if config.custom_sql:  # user-written SELECT over Silver tables replaces the form
        s = get_settings()
        sql = check_custom_sql(config.custom_sql, s.databricks_catalog, {s.databricks_silver_schema})
        return {**config.model_dump(), "sql": sql}

    base_cols = silver_columns(config.base)
    join_cols = silver_columns(config.join.source) if config.join else {}

    def resolve(column: str, used_for: str) -> tuple[str, str]:
        """Column name -> (b.`col` or j.`col`, type). The base table wins when both have it."""
        if column in base_cols:
            return f"b.{quote_identifier(column)}", base_cols[column]
        if column in join_cols:
            return f"j.{quote_identifier(column)}", join_cols[column]
        tables = config.base + (f" or {config.join.source}" if config.join else "")
        raise ValueError(f"{used_for} column '{column}' is not in Silver {tables}.")

    # FROM and optional JOIN
    from_sql = f"{_quoted(silver_table(config.base))} AS b"
    if config.join:
        j = config.join
        if j.left_key not in base_cols:
            raise ValueError(f"Join key '{j.left_key}' is not in Silver {config.base}.")
        if j.right_key not in join_cols:
            raise ValueError(f"Join key '{j.right_key}' is not in Silver {j.source}.")
        from_sql += (
            f" {j.how.upper()} JOIN {_quoted(silver_table(j.source))} AS j"
            f" ON b.{quote_identifier(j.left_key)} = j.{quote_identifier(j.right_key)}"
        )

    # Group-by columns, then measures
    group_exprs = [resolve(c, "Group-by")[0] for c in config.group_by]
    select_exprs = [f"{expr} AS {quote_identifier(c)}" for expr, c in zip(group_exprs, config.group_by)]
    for m in config.measures:
        col, col_type = resolve(m.column, "Measure")
        if m.func in NUMERIC_ONLY and not col_type.lower().startswith(NUMERIC_TYPES):
            raise ValueError(f"'{m.func}' needs a number, but '{m.column}' is {col_type}.")
        select_exprs.append(f"{AGG_SQL[m.func].format(col=col)} AS {quote_identifier(m.name)}")

    sql = f"SELECT {', '.join(select_exprs)} FROM {from_sql}"
    if config.filter:
        sql += f" WHERE {config.filter}"
    if group_exprs:
        sql += f" GROUP BY {', '.join(group_exprs)}"
    return {**config.model_dump(), "sql": sql}

# ---------- Dry run (count + sample rows) ----------
def _sample(sql: str) -> dict:
    try:
        total = databricks_service.query_rows(f"SELECT count(*) AS row_count FROM ({sql}) AS g")[0]["row_count"]
        rows = databricks_service.query_rows(f"SELECT * FROM ({sql}) AS g ORDER BY 1 LIMIT {SAMPLE_ROWS}")
    except Exception as exc:  # SQL errors (unknown column, wrong type) -> 400 with the reason, not a 500
        message = str(exc).split("\n")[0][:400]
        raise ValueError(f"Gold query failed: {message}") from exc
    return {"row_count": total, "rows": rows}


def preview(config: GoldConfigRequest) -> dict:
    sql = compile_config(config)["sql"]
    return {"sql": sql, **_sample(sql)}


# ---------- Save and read configs ----------
def save_config(name: str, config: GoldConfigRequest) -> dict:
    name = name.lower()
    quote_identifier(name)  # rejects unsafe names
    compiled = compile_config(config)
    result = {"sql": compiled["sql"], **_sample(compiled["sql"])}  # proves the SQL runs before saving

    record = {"gold_name": name, "target_table": gold_table(name), "config_json": json.dumps(compiled)}
    databricks_service.execute_statement(
        f"""
        MERGE INTO {gold_config_table()} AS t
        USING (SELECT :gold_name AS gold_name, :target_table AS target_table, :config_json AS config_json) AS s
        ON t.gold_name = s.gold_name
        WHEN MATCHED THEN UPDATE SET
          target_table = s.target_table, config_json = s.config_json,
          enabled = true, updated_at = current_timestamp()
        WHEN NOT MATCHED THEN INSERT
          (gold_name, target_table, config_json, enabled, created_at, updated_at)
          VALUES (s.gold_name, s.target_table, s.config_json, true, current_timestamp(), current_timestamp())
        """,
        record,
    )
    return {**record, "config": compiled, "preview": result}


def _row_to_config(row: dict) -> dict:
    row = dict(row)
    row["config"] = json.loads(row.pop("config_json") or "{}")
    return row


def list_configs() -> list[dict]:
    rows = databricks_service.query_rows(f"SELECT * FROM {gold_config_table()} ORDER BY gold_name")
    return [_row_to_config(r) for r in rows]


def get_config(name: str) -> dict:
    name = name.lower()
    quote_identifier(name)
    rows = databricks_service.query_rows(
        f"SELECT * FROM {gold_config_table()} WHERE gold_name = :name", {"name": name}
    )
    if not rows:
        raise ValueError(f"No Gold table named '{name}' has been saved yet.")
    return _row_to_config(rows[0])

# ---------- Silver tables for the UI pickers ----------
def silver_tables() -> list[dict]:
    from app.services import silver_service

    tables = []
    for cfg in silver_service.list_configs():
        name = cfg["source_name"]
        try:
            cols = silver_columns(name)
        except ValueError:
            continue  # rules saved, but the pipeline hasn't built the table yet
        tables.append({"name": name, "columns": [{"name": c, "type": t} for c, t in cols.items()]})
    return tables