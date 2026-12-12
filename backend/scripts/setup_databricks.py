"""Create the DataFlow catalog, schemas and landing volume (idempotent).

Run from backend/:  python -m scripts.setup_databricks
"""

from app.core.config import get_settings
from app.services import databricks_service as dbx
from app.services.databricks_service import quote_identifier as q

settings = get_settings()
catalog = settings.databricks_catalog

statements = [
    f"CREATE CATALOG IF NOT EXISTS {q(catalog)} COMMENT 'DataFlow self-service data platform'",
]

for schema, description in settings.databricks_schemas.items():
    statements.append(
        f"CREATE SCHEMA IF NOT EXISTS {q(catalog)}.{q(schema)} COMMENT '{description}'"
    )

statements.append(
    f"CREATE VOLUME IF NOT EXISTS "
    f"{q(catalog)}.{q(settings.databricks_landing_schema)}.{q(settings.databricks_landing_volume)} "
    f"COMMENT 'Raw files uploaded through the DataFlow UI'"
)

print("Statements to run:")
for statement in statements:
    print("  ", statement)

print("\nRunning (the warehouse may need a minute to start)...")
dbx.run_statements(statements)

print("\nVerification:")
print("  Schemas in", catalog, "->", dbx.list_schemas(catalog))
print("  Volumes in landing  ->", dbx.list_volumes(catalog, settings.databricks_landing_schema))
print("  Landing volume path ->", settings.landing_volume_path)