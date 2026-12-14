"""Turns Databricks SQL errors into clear 400 answers instead of 500 crashes.

A crash response has no CORS header, so the browser would show "Cannot reach the backend".
A missing table/schema/catalog usually means the workspace isn't set up yet (a newly connected one).
"""
from databricks.sql.exc import ServerOperationError
from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse

NOT_FOUND_CODES = ("TABLE_OR_VIEW_NOT_FOUND", "SCHEMA_NOT_FOUND", "CATALOG_NOT_FOUND")


def friendly_sql_error(error: Exception) -> str:
    lines = str(error).strip().splitlines()
    first = (lines[0] if lines else type(error).__name__)[:300]
    if any(code in first for code in NOT_FOUND_CODES):
        return f"{first} If this workspace is new, open Settings → Workspace setup → Set up my workspace."
    return f"Databricks query failed: {first}"


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ServerOperationError)
    async def databricks_sql_error(request: Request, error: ServerOperationError) -> JSONResponse:
        return JSONResponse(status_code=status.HTTP_400_BAD_REQUEST, content={"detail": friendly_sql_error(error)})
