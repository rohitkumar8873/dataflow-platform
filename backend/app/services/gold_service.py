import json

from databricks.sdk.errors import NotFound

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