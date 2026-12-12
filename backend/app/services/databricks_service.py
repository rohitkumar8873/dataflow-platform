"""Single place for all communication with Databricks."""

import logging
from functools import lru_cache
from typing import Any

import certifi
from databricks import sql
from databricks.sdk import WorkspaceClient

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class DatabricksNotConfiguredError(RuntimeError):
    """Raised when required DATABRICKS_* settings are missing."""


def _require_configured():
    settings = get_settings()
    if not settings.databricks_configured:
        raise DatabricksNotConfiguredError(
            "Databricks is not configured. Set DATABRICKS_HOST, DATABRICKS_TOKEN "
            "and DATABRICKS_WAREHOUSE_ID in backend/.env"
        )
    return settings


# ---------- Control plane (Databricks SDK) ----------

@lru_cache
def get_workspace_client() -> WorkspaceClient:
    """Create one authenticated WorkspaceClient and reuse it."""
    settings = _require_configured()
    return WorkspaceClient(
        host=settings.databricks_host,
        token=settings.databricks_token.get_secret_value(),
        auth_type="pat",
    )


def get_current_user() -> str:
    return get_workspace_client().current_user.me().user_name


def get_warehouse_info() -> dict[str, Any]:
    settings = _require_configured()
    warehouse = get_workspace_client().warehouses.get(settings.databricks_warehouse_id)
    return {
        "id": warehouse.id,
        "name": warehouse.name,
        "state": warehouse.state.value if warehouse.state else "UNKNOWN",
        "size": warehouse.cluster_size,
    }


def list_catalogs() -> list[str]:
    return sorted(catalog.name for catalog in get_workspace_client().catalogs.list())


# ---------- Data plane (SQL warehouse) ----------

def run_query(statement: str, parameters: dict[str, Any] | None = None, max_rows: int = 1000) -> dict[str, Any]:
    """Run SQL on the warehouse and return columns + rows (capped at max_rows)."""
    settings = _require_configured()
    logger.info("Running query on warehouse %s", settings.databricks_warehouse_id)

    with sql.connect(
        server_hostname=settings.databricks_server_hostname,
        http_path=settings.databricks_http_path,
        access_token=settings.databricks_token.get_secret_value(),
        _socket_timeout=settings.databricks_query_timeout_seconds,
        _tls_trusted_ca_file=certifi.where(),
    ) as connection:
        with connection.cursor() as cursor:
            cursor.execute(statement, parameters)
            rows = cursor.fetchmany(max_rows) if cursor.description else []
            columns = [col[0] for col in cursor.description] if cursor.description else []

    return {"columns": columns, "rows": [list(row) for row in rows], "row_count": len(rows)}