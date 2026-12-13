import json

from databricks.sdk.errors import NotFound

from app.core.config import get_settings
from app.schemas.dashboard import ChartSpec, DashboardRequest
from app.services import databricks_service, gold_service
from app.services.databricks_service import quote_identifier
from app.services.silver_service import _quoted


# ---------- Names (all from settings) ----------
def dashboard_config_table() -> str:
    s = get_settings()
    return ".".join(
        quote_identifier(p)
        for p in (s.databricks_catalog, s.databricks_metadata_schema, s.databricks_dashboard_config_table)
    )


# ---------- Gold tables and their columns (from Unity Catalog) ----------
def gold_columns(name: str) -> dict[str, str]:
    """Returns {column_name: type} for a built Gold table."""
    try:
        info = databricks_service.get_workspace_client().tables.get(gold_service.gold_table(name))
    except NotFound as exc:
        raise ValueError(f"Gold table '{name}' hasn't been built yet. Save it and run the pipeline first.") from exc
    columns = sorted(info.columns or [], key=lambda c: c.position or 0)
    return {c.name.lower(): c.type_text for c in columns}


def is_numeric(type_text: str) -> bool:
    return type_text.lower().startswith(gold_service.NUMERIC_TYPES)


def gold_tables() -> list[dict]:
    """Every saved Gold table that the pipeline has built, with its columns (for the UI pickers)."""
    tables = []
    for cfg in gold_service.list_configs():
        try:
            cols = gold_columns(cfg["gold_name"])
        except ValueError:
            continue  # saved, but not built yet
        tables.append({
            "name": cfg["gold_name"],
            "columns": [{"name": c, "type": t, "numeric": is_numeric(t)} for c, t in cols.items()],
        })
    return tables


# ---------- One safe query per chart ----------
AGG_SQL = {"sum": "sum({c})", "avg": "avg({c})", "min": "min({c})", "max": "max({c})", "count": "count({c})"}
ORDER_SQL = {"dimension": "label", "value_desc": "value DESC", "value_asc": "value ASC"}


def chart_sql(chart: ChartSpec) -> str:
    cols = gold_columns(chart.table)
    for role, column in (("Metric", chart.metric), ("Dimension", chart.dimension)):
        if column and column not in cols:
            raise ValueError(f"{role} column '{column}' is not in Gold table {chart.table}.")
    if chart.agg != "count" and not is_numeric(cols[chart.metric]):
        raise ValueError(f"'{chart.agg}' needs a number, but '{chart.metric}' is {cols[chart.metric]}.")

    value = f"{AGG_SQL[chart.agg].format(c=quote_identifier(chart.metric))} AS value"
    source = _quoted(gold_service.gold_table(chart.table))
    if chart.dimension is None:  # KPI: one number
        return f"SELECT {value} FROM {source}"
    dim = quote_identifier(chart.dimension)
    return (
        f"SELECT {dim} AS label, {value} FROM {source} "
        f"GROUP BY {dim} ORDER BY {ORDER_SQL[chart.sort]} LIMIT {chart.limit}"
    )


def chart_data(chart: ChartSpec) -> dict:
    sql = chart_sql(chart)
    return {"sql": sql, "rows": databricks_service.query_rows(sql)}