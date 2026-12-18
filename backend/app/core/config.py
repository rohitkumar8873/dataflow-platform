from contextvars import ContextVar
from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings, loaded from environment variables or backend/.env."""

    # --- App ---
    app_name: str = "DataFlow API"
    app_version: str = "0.1.0"
    environment: str = "development"
    cors_origins: str = "http://localhost:5173"
    # Public address of this API, written into the showcase site for its question box.
    # Empty: taken from the request (Render sends X-Forwarded-Proto, so it is https there).
    public_api_url: str = ""
    
    # Simple login (Phase 12). Empty APP_PASSWORD = login switched off (local dev).
    app_password: str = ""
    auth_secret: str = ""
    auth_token_hours: int = 12
    allow_guest: bool = False
    guest_token_hours: int = 2
    allow_connect: bool = False  # visitors may connect their own Databricks workspace
    connect_token_hours: int = 8  # how long a connected session lasts
    allow_sharing: bool = True  # admins may make read-only dashboard links; false switches every link off

    # --- Databricks connection ---
    databricks_host: str = ""
    databricks_token: SecretStr = SecretStr("")
    databricks_warehouse_id: str = ""
    databricks_query_timeout_seconds: int = 120

    # --- Unity Catalog layout (override any of these in .env) ---
    databricks_catalog: str = "dataflow"
    databricks_landing_schema: str = "landing"
    databricks_landing_volume: str = "raw_files"
    databricks_bronze_schema: str = "bronze"
    databricks_silver_schema: str = "silver"
    databricks_gold_schema: str = "gold"
    databricks_metadata_schema: str = "metadata"
    databricks_uploads_table: str = "file_uploads"
    databricks_bronze_config_table: str = "bronze_sources"
    databricks_workspace_dir: str = "/Shared/dataflow"
    # One pipeline builds Bronze, Silver and Gold. Older versions named it "dataflow_bronze";
    # a pipeline with the old name is renamed on the next deploy (it keeps its tables).
    databricks_bronze_pipeline_name: str = "dataflow_medallion"
    databricks_legacy_pipeline_name: str = "dataflow_bronze"
    databricks_silver_config_table: str = "silver_configs"
    databricks_gold_config_table: str = "gold_configs"
    databricks_dashboard_config_table: str = "dashboards"
    ai_model_endpoint: str = "databricks-llama-4-maverick"

    # Database connectors (Phase 39). Logins live in the Databricks secret scope, never here.
    db_pull_max_rows: int = 100_000  # per pull; with an incremental column a backlog catches up over the next pulls
    db_allow_private_hosts: bool = False  # true only when running DataFlow on your own machine (localhost databases)
    # Shared secret for the hourly GitHub Actions call that runs scheduled pulls. Empty: that endpoint is off.
    cron_secret: SecretStr = SecretStr("")

    # SQL Editor (Phase 42): read-only queries over every catalog the login can read
    sql_editor_max_rows: int = 1000
    sql_editor_timeout_seconds: int = 120

    # File upload rules (override in .env, no code change needed)
    upload_max_mb: int = 50
    upload_allowed_extensions: str = "csv,json,xlsx,parquet"
    upload_preview_rows: int = 20
    
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def databricks_configured(self) -> bool:
        return bool(
            self.databricks_host
            and self.databricks_token.get_secret_value()
            and self.databricks_warehouse_id
        )
    # AI assistant (Phase 9): a Databricks Foundation Model endpoint, called only from the backend
    # ai_model_endpoint: str = "databricks-meta-llama-3-3-70b-instruct"
    ai_max_rows: int = 200
    ai_query_timeout_seconds: int = 30

    @property
    def databricks_server_hostname(self) -> str:
        """Host without https:// and trailing slash, as the SQL connector expects."""
        return self.databricks_host.replace("https://", "").replace("http://", "").rstrip("/")

    @property
    def databricks_http_path(self) -> str:
        return f"/sql/1.0/warehouses/{self.databricks_warehouse_id}"

    @property
    def databricks_schemas(self) -> dict[str, str]:
        """Schema name -> description, for every schema the platform needs."""
        return {
            self.databricks_landing_schema: "Landing zone with the volume for raw uploaded files",
            self.databricks_bronze_schema: "Bronze layer - raw ingested data with audit columns",
            self.databricks_silver_schema: "Silver layer - cleaned and validated data",
            self.databricks_gold_schema: "Gold layer - business aggregations",
            self.databricks_metadata_schema: "Framework metadata - source configs, transformations, audit history",
        }

    @property
    def landing_volume_path(self) -> str:
        return (
            f"/Volumes/{self.databricks_catalog}/"
            f"{self.databricks_landing_schema}/{self.databricks_landing_volume}"
        )
        
    @property
    def upload_max_bytes(self) -> int:
        return self.upload_max_mb * 1024 * 1024

    @property
    def upload_allowed_extensions_list(self) -> list[str]:
        return [
            ext.strip().lower().lstrip(".")
            for ext in self.upload_allowed_extensions.split(",")
            if ext.strip()
        ]


@lru_cache
def _base_settings() -> Settings:
    """Create Settings once (from env/.env) and reuse it everywhere."""
    return Settings()


# The catalog this request works in (Settings → "DataFlow catalog", sent as X-DataFlow-Catalog).
# Each request runs in its own context, so one user's choice never affects another's.
_catalog: ContextVar[str | None] = ContextVar("dataflow_catalog", default=None)


def use_catalog(name: str | None) -> None:
    _catalog.set(name)


@lru_cache(maxsize=64)
def _with_catalog(catalog: str) -> Settings:
    """The same settings in another catalog. Each catalog gets its own pipeline, so they never share one."""
    base = _base_settings()
    return base.model_copy(update={
        "databricks_catalog": catalog,
        "databricks_bronze_pipeline_name": f"{base.databricks_bronze_pipeline_name}_{catalog}",
        "databricks_legacy_pipeline_name": f"{base.databricks_legacy_pipeline_name}_{catalog}",
    })


def get_settings() -> Settings:
    """Settings for this request: the base settings, in the catalog the request chose (if any)."""
    catalog = _catalog.get()
    if not catalog or catalog == _base_settings().databricks_catalog:
        return _base_settings()
    return _with_catalog(catalog)


def _clear_settings_cache() -> None:
    _base_settings.cache_clear()
    _with_catalog.cache_clear()


get_settings.cache_clear = _clear_settings_cache  # keeps get_settings.cache_clear() working as before
