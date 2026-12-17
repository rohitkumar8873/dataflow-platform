"""Project details for the catalog DataFlow works in: its name now, the showcase texts later.

Each catalog is one project. The details live in `<catalog>.metadata.project_info` as key/value rows, created on
first use, so older workspaces need no setup step. Only known keys are stored, each with a length limit.
"""
from app.core.config import get_settings
from app.services import databricks_service
from app.services.databricks_service import quote_identifier

FIELDS = {"name": 80, "tagline": 200}  # key -> max length


def info_table() -> str:
    s = get_settings()
    return ".".join(quote_identifier(p) for p in (s.databricks_catalog, s.databricks_metadata_schema, "project_info"))


def _ensure_table() -> None:
    databricks_service.execute_statement(
        f"CREATE TABLE IF NOT EXISTS {info_table()} (key STRING, value STRING, updated_at TIMESTAMP) "
        "COMMENT 'DataFlow project details: name and showcase texts'")


def get_info() -> dict:
    _ensure_table()
    rows = databricks_service.query_rows(f"SELECT key, value, updated_at FROM {info_table()}")
    values = {r["key"]: r["value"] for r in rows if r["key"] in FIELDS}
    return {"catalog": get_settings().databricks_catalog, **{k: values.get(k) or "" for k in FIELDS},
            "named": bool((values.get("name") or "").strip())}


def update_info(changes: dict) -> dict:
    clean = {}
    for key, value in changes.items():
        if key not in FIELDS or value is None:
            continue
        value = " ".join(str(value).split())  # one line, no stray spaces
        if len(value) > FIELDS[key]:
            raise ValueError(f"{key} can be at most {FIELDS[key]} characters.")
        clean[key] = value
    if "name" in clean and not clean["name"]:
        raise ValueError("Give the project a name.")
    _ensure_table()
    for key, value in clean.items():
        put_raw(key, value, ensured=True)
    return get_info()


def get_raw(key: str) -> str | None:
    """One stored value, e.g. the showcase texts as JSON (None when never saved)."""
    _ensure_table()
    rows = databricks_service.query_rows(f"SELECT value FROM {info_table()} WHERE key = :key", {"key": key})
    return rows[0]["value"] if rows else None


def put_raw(key: str, value: str, ensured: bool = False) -> None:
    if not ensured:
        _ensure_table()
    databricks_service.execute_statement(
        f"""MERGE INTO {info_table()} AS t USING (SELECT :key AS key, :value AS value) AS s ON t.key = s.key
            WHEN MATCHED THEN UPDATE SET value = s.value, updated_at = current_timestamp()
            WHEN NOT MATCHED THEN INSERT (key, value, updated_at) VALUES (s.key, s.value, current_timestamp())""",
        {"key": key, "value": value})
