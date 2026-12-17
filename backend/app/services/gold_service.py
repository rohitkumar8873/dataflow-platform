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


# ---------- Silver tables, in this catalog or another one ----------
def other_catalog(catalog: str | None) -> str | None:
    """The catalog name when it is not the one DataFlow works in, else None."""
    if not catalog or catalog.lower() == get_settings().databricks_catalog.lower():
        return None
    quote_identifier(catalog)
    return catalog.lower()


def silver_table_in(source: str, catalog: str | None = None) -> str:
    """catalog.silver.source: this catalog's Silver table, or another catalog's (same schema name)."""
    other = other_catalog(catalog)
    return f"{other}.{get_settings().databricks_silver_schema}.{source}" if other else silver_table(source)


def _label(source: str, catalog: str | None) -> str:
    other = other_catalog(catalog)
    return f"{other}.{source}" if other else source


def silver_columns(source: str, catalog: str | None = None) -> dict[str, str]:
    """Returns {column_name: type} for a Silver table, in table order."""
    try:
        info = databricks_service.get_workspace_client().tables.get(silver_table_in(source, catalog))
    except NotFound as exc:
        where = f" in catalog '{other_catalog(catalog)}'" if other_catalog(catalog) else ""
        raise ValueError(
            f"Silver table for '{source}'{where} doesn't exist yet (or you can't read it). "
            "Save its Silver rules and run the pipeline in that catalog first."
        ) from exc
    columns = sorted(info.columns or [], key=lambda c: c.position or 0)
    return {c.name.lower(): c.type_text for c in columns}

def joins_of(config: dict) -> list[dict]:
    """The joins of a saved config: the list in new configs, the single join in older ones."""
    if config.get("joins"):
        return [j for j in config["joins"] if isinstance(j, dict)]
    return [config["join"]] if isinstance(config.get("join"), dict) else []


def local_sources(config: dict) -> set[str]:
    """Silver sources of THIS catalog a saved config reads through the form (base and joins)."""
    out = {config["base"]} if config.get("base") and not config.get("base_catalog") else set()
    return out | {j["source"] for j in joins_of(config) if j.get("source") and not j.get("catalog")}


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

    config = config.model_copy(update={
        "base_catalog": other_catalog(config.base_catalog),
        "joins": [j.model_copy(update={"catalog": other_catalog(j.catalog)}) for j in config.joins],
    })
    # Every table in the query: (alias, label, columns). The base table is b, the joins j1, j2, ...
    tables = [("b", _label(config.base, config.base_catalog), silver_columns(config.base, config.base_catalog))]
    for number, j in enumerate(config.joins, start=1):
        tables.append((f"j{number}", _label(j.source, j.catalog), silver_columns(j.source, j.catalog)))

    def resolve(column: str, used_for: str) -> tuple[str, str]:
        """Column name -> (alias.`col`, type). The base table wins, then the joins in order."""
        for alias, _, cols in tables:
            if column in cols:
                return f"{alias}.{quote_identifier(column)}", cols[column]
        names = " or ".join(label for _, label, _ in tables)
        raise ValueError(f"{used_for} column '{column}' is not in Silver {names}.")

    # FROM and the JOINs
    from_sql = f"{_quoted(silver_table_in(config.base, config.base_catalog))} AS b"
    for number, j in enumerate(config.joins, start=1):
        left_alias, left_label, left_cols = tables[j.left_table]
        if j.left_key not in left_cols:
            raise ValueError(f"Join key '{j.left_key}' is not in Silver {left_label}.")
        if j.right_key not in tables[number][2]:
            raise ValueError(f"Join key '{j.right_key}' is not in Silver {tables[number][1]}.")
        left_sql = f"{left_alias}.{quote_identifier(j.left_key)}"
        right_sql = f"j{number}.{quote_identifier(j.right_key)}"
        if j.ignore_case:  # text keys only; casting makes numbers and dates compare as text too
            left_sql = f"lower(trim(CAST({left_sql} AS STRING)))"
            right_sql = f"lower(trim(CAST({right_sql} AS STRING)))"
        from_sql += (
            f" {j.how.upper()} JOIN {_quoted(silver_table_in(j.source, j.catalog))} AS j{number}"
            f" ON {left_sql} = {right_sql}"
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

    try:
        previous = get_config(name)["config"]
    except ValueError:
        previous = None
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
    from app.services import cross_catalog_service  # notes the Silver tables it reads in other catalogs

    notes = cross_catalog_service.sync(name, previous, compiled)
    return {**record, "config": compiled, "preview": result, "notes": notes}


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
def silver_tables(catalog: str | None = None) -> list[dict]:
    """Silver tables for the pickers: this catalog's, or another catalog's when one is named."""
    from app.core.config import _catalog
    from app.services import silver_service

    other = other_catalog(catalog)
    token = _catalog.set(other) if other else None  # read that catalog's metadata, just for this call
    try:
        tables = []
        for cfg in silver_service.list_configs():
            name = cfg["source_name"]
            try:
                cols = silver_columns(name)
            except ValueError:  # rules saved, but the pipeline hasn't built the table yet: listed, not usable
                tables.append({"name": name, "catalog": other, "built": False, "columns": []})
                continue
            tables.append({"name": name, "catalog": other, "built": True,
                           "columns": [{"name": c, "type": t} for c, t in cols.items()]})
        return tables
    except Exception as exc:  # noqa: BLE001 - no DataFlow metadata in that catalog, or no access
        if other:
            raise ValueError(f"Catalog '{other}' has no DataFlow Silver tables you can read "
                             f"({str(exc).splitlines()[0][:200]}).") from None
        raise
    finally:
        if token is not None:
            _catalog.reset(token)