"""Single place for all communication with Databricks."""

import logging
import re
from functools import lru_cache
from typing import Any

import certifi
from databricks import sql
from databricks.sdk import WorkspaceClient
from databricks.sdk.config import Config

from app.core.config import Settings, get_settings
from app.core.workspace import Workspace, current_workspace

logger = logging.getLogger(__name__)

_IDENTIFIER_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


class DatabricksNotConfiguredError(RuntimeError):
    """Raised when required DATABRICKS_* settings are missing."""


def _require_configured() -> Settings:
    settings = get_settings()
    if current_workspace() is not None:
        return settings
    if not settings.databricks_configured:
        raise DatabricksNotConfiguredError(
            "Databricks is not configured. Set DATABRICKS_HOST, DATABRICKS_TOKEN "
            "and DATABRICKS_WAREHOUSE_ID in backend/.env"
        )
    return settings


def quote_identifier(name: str) -> str:
    """Validate a catalog/schema/table/column name and wrap it in backticks.

    Names cannot be passed as SQL parameters, so we only allow letters,
    digits and underscores. This blocks SQL injection through names.
    """
    if not _IDENTIFIER_RE.fullmatch(name or ""):
        raise ValueError(f"Invalid SQL identifier: {name!r}")
    return f"`{name}`"


# ---------- Control plane (Databricks SDK) ----------

def _workspace() -> Workspace:
    """The workspace of this request: a connected user's own, or the server's (DATABRICKS_* settings)."""
    ws = current_workspace()
    if ws is not None:
        return ws
    s = _require_configured()
    return Workspace(
        host=s.databricks_host,
        token=s.databricks_token.get_secret_value(),
        warehouse_id=s.databricks_warehouse_id,
        http_path=s.databricks_http_path,
    )


def current_host() -> str:
    """Host of the workspace this request runs on (shown on the Settings page)."""
    return _workspace().host


def workspace_key() -> str:
    """Per-workspace cache key (a hash; never contains the token)."""
    return f"{_workspace().cache_key}:{get_settings().databricks_catalog}"  # per workspace and catalog


@lru_cache(maxsize=32)
def _client_for(ws: Workspace) -> WorkspaceClient:
    # 60s retry limit: a wrong host fails within a minute instead of retrying for 5 minutes
    return WorkspaceClient(config=Config(host=ws.host, token=ws.token, auth_type="pat", retry_timeout_seconds=60))


def get_workspace_client() -> WorkspaceClient:
    """One authenticated client per workspace, reused."""
    return _client_for(_workspace())


def get_current_user() -> str:
    return get_workspace_client().current_user.me().user_name


def get_warehouse_info() -> dict[str, Any]:
    settings = _require_configured()
    warehouse = get_workspace_client().warehouses.get(_workspace().warehouse_id)
    return {
        "id": warehouse.id,
        "name": warehouse.name,
        "state": warehouse.state.value if warehouse.state else "UNKNOWN",
        "size": warehouse.cluster_size,
    }


def list_catalogs() -> list[str]:
    return sorted(catalog.name for catalog in get_workspace_client().catalogs.list())


def list_schemas(catalog: str) -> list[str]:
    return sorted(schema.name for schema in get_workspace_client().schemas.list(catalog_name=catalog))


def list_volumes(catalog: str, schema: str) -> list[str]:
    client = get_workspace_client()
    return sorted(volume.name for volume in client.volumes.list(catalog_name=catalog, schema_name=schema))


# ---------- Data plane (SQL warehouse) ----------

def _connect(settings: Settings):
    return sql.connect(
        server_hostname=_workspace().server_hostname,
        http_path=_workspace().sql_http_path,
        access_token=_workspace().token,
        _socket_timeout=settings.databricks_query_timeout_seconds,
        _tls_trusted_ca_file=certifi.where(),
    )


def run_query(statement: str, parameters: dict[str, Any] | None = None, max_rows: int = 1000) -> dict[str, Any]:
    """Run one SQL query and return columns + rows (capped at max_rows)."""
    settings = _require_configured()
    logger.info("Running query on warehouse %s", _workspace().warehouse_id)

    with _connect(settings) as connection:
        with connection.cursor() as cursor:
            cursor.execute(statement, parameters)
            rows = cursor.fetchmany(max_rows) if cursor.description else []
            columns = [col[0] for col in cursor.description] if cursor.description else []

    return {"columns": columns, "rows": [list(row) for row in rows], "row_count": len(rows)}


def run_statements(statements: list[str]) -> None:
    """Run several statements (DDL) over ONE connection, in order."""
    settings = _require_configured()
    with _connect(settings) as connection:
        with connection.cursor() as cursor:
            for statement in statements:
                logger.info("Executing: %s", statement)
                cursor.execute(statement)
                

def execute_statement(statement: str, parameters: dict | None = None) -> None:
    """Run one INSERT/UPDATE statement. Values go in :named parameters, never string formatting."""
    settings = get_settings()
    with _connect(settings) as connection:
        with connection.cursor() as cursor:
            cursor.execute(statement, parameters or {})
            

def query_rows(statement: str, parameters: dict | None = None, max_rows: int = 1000) -> list[dict]:
    """Run a SELECT with :named parameters and return rows as dicts."""
    settings = get_settings()
    with _connect(settings) as connection:
        with connection.cursor() as cursor:
            cursor.execute(statement, parameters or {})
            names = [col[0] for col in cursor.description]
            return [dict(zip(names, row)) for row in cursor.fetchmany(max_rows)]
        
        
def run_query_with_timeout(statement: str, timeout_seconds: int, max_rows: int) -> dict[str, Any]:
    """Run ONE read-only query with a server-side time limit (used for AI-generated SQL)."""
    settings = _require_configured()
    with _connect(settings) as connection:
        with connection.cursor() as cursor:
            cursor.execute(f"SET STATEMENT_TIMEOUT = {int(timeout_seconds)}")  # Databricks stops it after n seconds
            cursor.execute(statement)
            columns = [col[0] for col in cursor.description] if cursor.description else []
            rows = [dict(zip(columns, row)) for row in cursor.fetchmany(max_rows)] if columns else []
    return {"columns": columns, "rows": rows, "row_count": len(rows)}

def run_select(statement: str, timeout_seconds: int, max_rows: int) -> dict[str, Any]:
    """Run ONE checked read-only query with a time limit. Rows stay lists, so repeated column names are kept."""
    settings = _require_configured()
    with _connect(settings) as connection:
        with connection.cursor() as cursor:
            cursor.execute(f"SET STATEMENT_TIMEOUT = {int(timeout_seconds)}")
            cursor.execute(statement)
            description = cursor.description or []
            rows = [list(row) for row in cursor.fetchmany(max_rows)] if description else []
    return {"columns": [{"name": d[0], "type": str(d[1] or "")} for d in description], "rows": rows}
