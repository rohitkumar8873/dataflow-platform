"""Turn exceptions into clean JSON responses: {"detail": "..."}."""

import logging
import requests

from databricks.sdk.errors import DatabricksError
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.services.databricks_service import DatabricksNotConfiguredError

logger = logging.getLogger(__name__)

# Databricks error_code fragment -> HTTP status
DATABRICKS_STATUS_MAP = [
    ("ALREADY_EXISTS", 409),
    ("NOT_FOUND", 404),
    ("DOES_NOT_EXIST", 404),
    ("PERMISSION_DENIED", 403),
    ("UNAUTHENTICATED", 401),
    ("INVALID_PARAMETER", 400),
]


def _error(status_code: int, message: str) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"detail": message})


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(ValueError)
    async def handle_value_error(request: Request, exc: ValueError):
        return _error(400, str(exc))

    @app.exception_handler(DatabricksNotConfiguredError)
    async def handle_not_configured(request: Request, exc: DatabricksNotConfiguredError):
        return _error(503, str(exc))

    @app.exception_handler(DatabricksError)
    async def handle_databricks_error(request: Request, exc: DatabricksError):
        error_code = (getattr(exc, "error_code", None) or "").upper()
        for fragment, status_code in DATABRICKS_STATUS_MAP:
            if fragment in error_code:
                logger.warning("Databricks %s on %s %s: %s", error_code, request.method, request.url.path, exc)
                return _error(status_code, str(exc))

        logger.exception("Unexpected Databricks error on %s %s", request.method, request.url.path)
        return _error(502, f"Databricks error: {exc}")
    
    @app.exception_handler(requests.exceptions.Timeout)
    async def databricks_timeout(request: Request, exc: requests.exceptions.Timeout) -> JSONResponse:
        logging.getLogger(__name__).warning("Databricks timeout on %s: %s", request.url.path, exc)
        return _error(
            504,
            "Databricks took too long to respond. The action may still have started; "
            "check its status before retrying.",
        )

    @app.exception_handler(requests.exceptions.ConnectionError)
    async def databricks_unreachable(request: Request, exc: requests.exceptions.ConnectionError) -> JSONResponse:
        logging.getLogger(__name__).warning("Databricks unreachable on %s: %s", request.url.path, exc)
        return _error(503, "Can't reach Databricks. Check your internet connection and DATABRICKS_HOST.")