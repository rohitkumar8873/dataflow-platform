"""List and create Unity Catalog objects through the Databricks SDK (no SQL warehouse needed)."""

import logging
from typing import Any

from app.services.databricks_service import get_workspace_client, quote_identifier

logger = logging.getLogger(__name__)

HIDDEN_SCHEMAS = {"information_schema"}


def _enum_value(value: Any) -> Any:
    return getattr(value, "value", value)


def list_catalogs() -> list[dict[str, Any]]:
    catalogs = get_workspace_client().catalogs.list()
    return sorted(
        (
            {
                "name": c.name,
                "comment": c.comment,
                "type": _enum_value(c.catalog_type),
                "owner": c.owner,
            }
            for c in catalogs
        ),
        key=lambda c: c["name"],
    )


def list_schemas(catalog: str) -> list[dict[str, Any]]:
    quote_identifier(catalog)  # validate input
    schemas = get_workspace_client().schemas.list(catalog_name=catalog)
    return sorted(
        (
            {"name": s.name, "full_name": s.full_name, "comment": s.comment, "owner": s.owner}
            for s in schemas
            if s.name not in HIDDEN_SCHEMAS
        ),
        key=lambda s: s["name"],
    )


def list_volumes(catalog: str, schema: str) -> list[dict[str, Any]]:
    quote_identifier(catalog)
    quote_identifier(schema)
    volumes = get_workspace_client().volumes.list(catalog_name=catalog, schema_name=schema)
    return sorted(
        (
            {
                "name": v.name,
                "full_name": v.full_name,
                "comment": v.comment,
                "volume_type": _enum_value(v.volume_type),
                "path": f"/Volumes/{catalog}/{schema}/{v.name}",
            }
            for v in volumes
        ),
        key=lambda v: v["name"],
    )


def create_catalog(name: str, comment: str | None) -> dict[str, Any]:
    from app.services.databricks_service import run_statements  # local import: keeps this module's imports as they were

    logger.info("Creating catalog %s", name)
    # SQL, not catalogs.create(): on Free Edition (Default Storage, no metastore storage root) the API demands a
    # storage location, while SQL CREATE CATALOG uses Default Storage. Same reason "Set up my workspace" works.
    run_statements([f"CREATE CATALOG {quote_identifier(name)}"])
    client = get_workspace_client()
    if comment:
        client.catalogs.update(name=name, comment=comment)  # via the API: no SQL string escaping needed
    c = client.catalogs.get(name)
    return {"name": c.name, "comment": c.comment, "type": _enum_value(c.catalog_type), "owner": c.owner}


def create_schema(catalog: str, name: str, comment: str | None) -> dict[str, Any]:
    quote_identifier(catalog)
    quote_identifier(name)
    logger.info("Creating schema %s.%s", catalog, name)
    s = get_workspace_client().schemas.create(name=name, catalog_name=catalog, comment=comment)
    return {"name": s.name, "full_name": s.full_name, "comment": s.comment, "owner": s.owner}