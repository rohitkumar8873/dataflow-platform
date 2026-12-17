"""Data lineage: which source feeds which Bronze, Silver and Gold table, and which dashboards read them.

Everything comes from the metadata tables the app already keeps (uploads, bronze_sources, silver_configs,
gold_configs, dashboards), so nothing is hardcoded. One failing metadata read doesn't break the graph:
that layer is left out and a warning says why.
"""
import json

import sqlglot
from sqlglot import exp

from app.core.ai_sql_guard import DIALECT
from app.core.config import get_settings
from app.services import (
    bronze_service, dashboard_service, databricks_service, gold_service, silver_service,
)
from app.services.databricks_service import quote_identifier
from app.services.upload_service import uploads_table

LAYERS = ["source", "bronze", "silver", "gold", "dashboard"]
SAMPLE_ROWS = 5


def node_id(layer: str, name: str) -> str:
    return f"{layer}:{name}"


def _upload_sources() -> list[dict]:
    return databricks_service.query_rows(
        f"""
        SELECT source_name,
               COUNT(*)                              AS file_count,
               MAX(uploaded_at)                      AS last_uploaded_at,
               MAX_BY(file_type, uploaded_at)        AS file_type,
               MAX_BY(original_filename, uploaded_at) AS latest_file
        FROM {uploads_table()}
        GROUP BY source_name
        """
    )


def silver_sources_in_sql(sql: str | None) -> set[str]:
    """Silver table names a Gold query reads, e.g. {'orders', 'customers'}. Unreadable SQL gives an empty set."""
    if not sql:
        return set()
    try:
        tree = sqlglot.parse_one(sql, read=DIALECT)
    except Exception:  # noqa: BLE001 - lineage is best effort; a bad query just shows no edge
        return set()
    s = get_settings()
    schema, here = s.databricks_silver_schema.lower(), s.databricks_catalog.lower()
    out = set()
    for t in tree.find_all(exp.Table):
        if t.db and t.db.lower() == schema:
            catalog = (t.catalog or "").lower()
            out.add(t.name.lower() if catalog in ("", here) else f"{catalog}.{t.name.lower()}")
    return out


def gold_inputs(config: dict) -> set[str]:
    """The Silver sources one saved Gold config reads: form base and join, plus any table in its SQL."""
    names = set()
    if config.get("base"):
        names.add(str(config["base"]).lower())
    if config.get("base_catalog"):  # another catalog's Silver table: "catalog.source"
        names = {f"{config['base_catalog']}.{n}" for n in names}
    for join in gold_service.joins_of(config):
        if join.get("source"):
            source = str(join["source"]).lower()
            names.add(f"{join['catalog']}.{source}" if join.get("catalog") else source)
    return names | silver_sources_in_sql(config.get("sql"))


def _safe(label: str, read, warnings: list[str]) -> list[dict]:
    try:
        return read()
    except Exception as exc:  # noqa: BLE001 - keep the rest of the graph
        warnings.append(f"{label}: {exc}")
        return []


def build_lineage() -> dict:
    """Nodes (one per source/table/dashboard) and edges (data flowing left to right)."""
    warnings: list[str] = []
    nodes: dict[str, dict] = {}
    edges: set[tuple[str, str]] = set()

    def add(layer: str, name: str, **details) -> str:
        nid = node_id(layer, name)
        nodes.setdefault(nid, {"id": nid, "layer": layer, "name": name, "details": {}})
        nodes[nid]["details"].update({k: v for k, v in details.items() if v is not None})
        return nid

    for row in _safe("Uploads", _upload_sources, warnings):
        latest = str(row.get("latest_file") or "")
        add("source", row["source_name"],
            kind="api" if latest.endswith("_api.csv") else "file",
            file_type=row.get("file_type"), file_count=row.get("file_count"),
            last_uploaded_at=row.get("last_uploaded_at"))

    for row in _safe("Bronze sources", bronze_service.list_sources, warnings):
        name = row["source_name"]
        bronze = add("bronze", name, table=row.get("target_table"), file_format=row.get("file_format"),
                     enabled=bool(row.get("enabled")))
        if node_id("source", name) in nodes:
            edges.add((node_id("source", name), bronze))

    for row in _safe("Silver configs", silver_service.list_configs, warnings):
        name = row["source_name"]
        config = row.get("config") or {}
        silver = add("silver", name, table=silver_service.silver_table(name),
                     primary_keys=config.get("primary_keys") or [],
                     checks=len(config.get("expectations") or []),
                     custom_sql=bool(config.get("custom_sql")))
        edges.add((add("bronze", name), silver))

    for row in _safe("Gold configs", gold_service.list_configs, warnings):
        name = row["gold_name"]
        config = row.get("config") or {}
        gold = add("gold", name, table=row.get("target_table") or gold_service.gold_table(name),
                   sql=config.get("sql"), custom_sql=bool(config.get("custom_sql")))
        for source in sorted(gold_inputs(config)):
            if "." in source:  # Silver table from another catalog: its own node, marked external
                catalog, name_in = source.split(".", 1)
                node = add("silver", source, table=gold_service.silver_table_in(name_in, catalog),
                           catalog=catalog, external=True)
            else:
                node = add("silver", source)
            edges.add((node, gold))

    for board in _safe("Dashboards", dashboard_service.list_dashboards, warnings):
        name = board["dashboard_name"]
        charts = board.get("charts") or []
        dash = add("dashboard", name, charts=[c.get("title") for c in charts])
        for table in sorted({str(c.get("table", "")).lower() for c in charts if c.get("table")}):
            edges.add((add("gold", table), dash))

    order = {layer: i for i, layer in enumerate(LAYERS)}
    return {
        "layers": LAYERS,
        "nodes": sorted(nodes.values(), key=lambda n: (order[n["layer"]], n["name"])),
        "edges": [{"from": a, "to": b} for a, b in sorted(edges)],
        "warnings": warnings,
    }


def _table_for(layer: str, name: str) -> str:
    s = get_settings()
    schema = {"bronze": s.databricks_bronze_schema, "silver": s.databricks_silver_schema,
              "gold": s.databricks_gold_schema}.get(layer)
    if not schema:
        raise ValueError(f"'{layer}' has no table to look at. Use bronze, silver or gold.")
    return ".".join(quote_identifier(p) for p in (s.databricks_catalog, schema, name.lower()))


def table_stats(layer: str, name: str) -> dict:
    """Row count, columns and a few rows of one table, for the node panel."""
    table = _table_for(layer, name)
    try:
        count = databricks_service.query_rows(f"SELECT COUNT(*) AS row_count FROM {table}")[0]["row_count"]
        rows = databricks_service.query_rows(f"SELECT * FROM {table} LIMIT {SAMPLE_ROWS}")
    except Exception as exc:
        if "TABLE_OR_VIEW_NOT_FOUND" in str(exc):
            raise ValueError(f"{layer.title()} table '{name}' doesn't exist yet. Run the pipeline first.") from exc
        raise
    return {
        "layer": layer,
        "name": name.lower(),
        "row_count": count,
        "columns": list(rows[0].keys()) if rows else [],
        "rows": json.loads(json.dumps(rows, default=str)),
    }
