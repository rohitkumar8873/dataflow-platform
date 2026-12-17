"""Gold tables that read Silver tables in another catalog.

When a Gold table in catalog b reads `a.silver.orders`, catalog a gets a row in its own
`metadata.external_readers` table ("b.orders_by_segment reads orders"). That way deleting the Silver rules in a
is blocked while b still needs them, without scanning every catalog. A catalog that can't be written to (no
permission) only loses that safety net: the Gold save still works and says so.
"""
from app.core.config import get_settings
from app.services import databricks_service
from app.services.databricks_service import quote_identifier


def readers_table(catalog: str | None = None) -> str:
    s = get_settings()
    return ".".join(quote_identifier(p) for p in (catalog or s.databricks_catalog, s.databricks_metadata_schema,
                                                  "external_readers"))


def external_inputs(config: dict) -> set[tuple[str, str]]:
    """(catalog, source) pairs a saved Gold config reads from other catalogs."""
    out = set()
    if config.get("base") and config.get("base_catalog"):
        out.add((config["base_catalog"], config["base"]))
    from app.services.gold_service import joins_of  # local import: gold_service imports this module
    for join in joins_of(config):
        if join.get("source") and join.get("catalog"):
            out.add((join["catalog"], join["source"]))
    return out


def _reader(gold_name: str) -> str:
    return f"{get_settings().databricks_catalog}.{gold_name}"


def sync(gold_name: str, old_config: dict | None, new_config: dict | None) -> list[str]:
    """Moves the reader rows from the old inputs to the new ones. Returns notes for inputs it could not mark."""
    old, new = external_inputs(old_config or {}), external_inputs(new_config or {})
    notes, reader = [], _reader(gold_name)
    for catalog, source in old - new:
        try:
            databricks_service.execute_statement(
                f"DELETE FROM {readers_table(catalog)} WHERE source_name = :source AND reader = :reader",
                {"source": source, "reader": reader})
        except Exception:  # noqa: BLE001 - the table may not exist; nothing to remove then
            pass
    for catalog, source in new - old:
        try:
            table = readers_table(catalog)
            databricks_service.execute_statement(
                f"CREATE TABLE IF NOT EXISTS {table} (source_name STRING, reader STRING, updated_at TIMESTAMP) "
                "COMMENT 'Gold tables in other catalogs that read this catalog''s Silver tables'")
            databricks_service.execute_statement(
                f"""MERGE INTO {table} AS t USING (SELECT :source AS source_name, :reader AS reader) AS s
                    ON t.source_name = s.source_name AND t.reader = s.reader
                    WHEN NOT MATCHED THEN INSERT (source_name, reader, updated_at)
                    VALUES (s.source_name, s.reader, current_timestamp())""",
                {"source": source, "reader": reader})
        except Exception:  # noqa: BLE001 - e.g. read-only access to that catalog
            notes.append(f"Couldn't note in catalog '{catalog}' that this Gold table reads its '{source}' "
                         "(no write access), so deleting that Silver table there won't warn about it.")
    return notes


def readers_of(source: str) -> list[str]:
    """Gold tables in other catalogs that read this catalog's Silver `source`."""
    try:
        rows = databricks_service.query_rows(
            f"SELECT reader FROM {readers_table()} WHERE source_name = :source ORDER BY reader", {"source": source})
    except Exception:  # noqa: BLE001 - no table yet: nobody outside reads it
        return []
    return [r["reader"] for r in rows]
