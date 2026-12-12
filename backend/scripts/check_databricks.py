"""Manual connectivity check. Run from backend/: python -m scripts.check_databricks"""

from app.core.config import get_settings
from app.services import databricks_service as dbx

settings = get_settings()
print(f"Host:       {settings.databricks_host}")
print(f"Token:      {settings.databricks_token}")  # SecretStr -> prints **********
print(f"Warehouse:  {settings.databricks_warehouse_id}")
print()

print("1) Current user  ->", dbx.get_current_user())
print("2) Warehouse     ->", dbx.get_warehouse_info())
print("3) Catalogs      ->", dbx.list_catalogs())

print("4) Running SQL (may take up to a minute if the warehouse is starting)...")
result = dbx.run_query("SELECT current_user() AS user, current_catalog() AS catalog, current_timestamp() AS now")
print("   Columns:", result["columns"])
print("   Row:    ", result["rows"][0])