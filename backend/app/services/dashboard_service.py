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

# ---------- Save, list, load and delete dashboards ----------
def _clean_name(name: str) -> str:
    name = name.lower()
    quote_identifier(name)  # rejects unsafe names
    return name


def save_dashboard(name: str, dashboard: DashboardRequest) -> dict:
    name = _clean_name(name)
    for chart in dashboard.charts:
        chart_sql(chart)  # checks every chart's table and columns before saving
    record = {"dashboard_name": name, "config_json": dashboard.model_dump_json()}
    databricks_service.execute_statement(
        f"""
        MERGE INTO {dashboard_config_table()} AS t
        USING (SELECT :dashboard_name AS dashboard_name, :config_json AS config_json) AS s
        ON t.dashboard_name = s.dashboard_name
        WHEN MATCHED THEN UPDATE SET config_json = s.config_json, updated_at = current_timestamp()
        WHEN NOT MATCHED THEN INSERT (dashboard_name, config_json, created_at, updated_at)
          VALUES (s.dashboard_name, s.config_json, current_timestamp(), current_timestamp())
        """,
        record,
    )
    return {"dashboard_name": name, **dashboard.model_dump()}


def _row_to_dashboard(row: dict) -> dict:
    return {
        "dashboard_name": row["dashboard_name"],
        "updated_at": row["updated_at"],
        **json.loads(row["config_json"] or '{"charts": []}'),
    }


def list_dashboards() -> list[dict]:
    rows = databricks_service.query_rows(
        f"SELECT dashboard_name, config_json, updated_at FROM {dashboard_config_table()} ORDER BY dashboard_name"
    )
    return [_row_to_dashboard(r) for r in rows]


def get_dashboard(name: str) -> dict:
    rows = databricks_service.query_rows(
        f"SELECT dashboard_name, config_json, updated_at FROM {dashboard_config_table()} WHERE dashboard_name = :name",
        {"name": _clean_name(name)},
    )
    if not rows:
        raise ValueError(f"No dashboard named '{name}'.")
    return _row_to_dashboard(rows[0])


def delete_dashboard(name: str) -> dict:
    name = _clean_name(name)
    get_dashboard(name)  # clear error if it doesn't exist
    databricks_service.execute_statement(
        f"DELETE FROM {dashboard_config_table()} WHERE dashboard_name = :name", {"name": name}
    )
    from app.services import share_service  # its links go with it (late import: share_service imports this module)
    share_service.revoke_all(name)
    return {"deleted": name}