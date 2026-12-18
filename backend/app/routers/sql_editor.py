"""SQL Editor API: read-only queries over every catalog, the catalog browser and saved queries. Admins and
connected users only (guests are blocked in auth.GUEST_BLOCKED_PREFIXES)."""
from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from app.services import sql_editor_service as svc

router = APIRouter(prefix="/api/sql", tags=["sql-editor"])


class SqlBody(BaseModel):
    sql: str = Field(..., max_length=svc.MAX_SQL_CHARS)


@router.post("/run")
def run(body: SqlBody):
    """Check and run one read-only query. At most SQL_EDITOR_MAX_ROWS rows come back."""
    return svc.run(body.sql)


@router.post("/split")
def split(body: SqlBody):
    """Split editor text into statements and check every one of them, before the editor runs them one by one."""
    return {"statements": svc.split(body.sql)}


@router.post("/format")
def format_sql(body: SqlBody):
    return {"sql": svc.format_sql(body.sql)}


@router.get("/catalogs")
def catalogs():
    return svc.catalogs()


@router.get("/schemas")
def schemas(catalog: str = Query(..., max_length=255)):
    return svc.schemas(catalog)


@router.get("/tables")
def tables(catalog: str = Query(..., max_length=255), schema: str = Query(..., max_length=255)):
    return svc.tables(catalog, schema)


@router.get("/columns")
def columns(catalog: str = Query(..., max_length=255), schema: str = Query(..., max_length=255),
            table: str = Query(..., max_length=255)):
    return svc.columns(catalog, schema, table)


@router.get("/saved")
def list_saved():
    return svc.list_saved()


@router.put("/saved/{name}")
def save(name: str, body: SqlBody):
    return svc.save(name, body.sql)


@router.delete("/saved/{name}")
def delete_saved(name: str):
    return svc.delete_saved(name)
