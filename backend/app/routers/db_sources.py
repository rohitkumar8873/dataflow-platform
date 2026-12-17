"""Database connectors API: browse a database, preview a table, save it as a source, pull it now or on a schedule.

Passwords arrive as SecretStr (hidden in errors and logs), go straight to the Databricks secret scope and are
never sent back. /api/cron/db-pulls has no login: it is called by the hourly GitHub Actions workflow with the
CRON_SECRET header, and it can only pull the sources already saved here.
"""
import hmac
from typing import Literal

from fastapi import APIRouter, Header, HTTPException, Query, status
from pydantic import BaseModel, Field, SecretStr

from app.core.auth import CATALOG_RE
from app.core.config import get_settings, use_catalog
from app.core.workspace import use_workspace
from app.services import db_source_service as svc

router = APIRouter(prefix="/api/db-sources", tags=["db-sources"])
cron_router = APIRouter(prefix="/api/cron", tags=["cron"])

Engine = Literal["postgresql", "mysql", "mariadb", "sqlserver"]
Tls = Literal["verify", "require", "off"]
MIN_CRON_SECRET = 32


class Connection(BaseModel):
    engine: Engine
    host: str = Field(..., min_length=1, max_length=253)
    port: int | None = Field(None, ge=1, le=65535)
    database: str = Field(..., min_length=1, max_length=128)
    user: str = Field("", max_length=128)
    password: SecretStr | None = None  # empty: use the login saved for source_name
    tls: Tls = "verify"

    def plain(self) -> dict:
        data = self.model_dump(exclude={"password"})
        data["password"] = self.password.get_secret_value() if self.password else ""
        return data


class BrowseRequest(BaseModel):
    connection: Connection
    source_name: str | None = Field(None, max_length=60)


class PreviewRequest(BrowseRequest):
    schema_name: str = Field("", max_length=128)
    table: str = Field(..., min_length=1, max_length=128)


class SaveRequest(BaseModel):
    connection: Connection
    schema_name: str = Field("", max_length=128)
    table: str = Field(..., min_length=1, max_length=128)
    columns: list[str] = Field(default_factory=list, max_length=500)
    incremental_column: str = Field("", max_length=128)
    refresh_hours: int = 24
    on_schedule: bool = True


class UpdateRequest(BaseModel):
    on_schedule: bool | None = None
    refresh_hours: int | None = None


class PullRequest(BaseModel):
    run_pipeline: bool = True


def _source(name: str | None) -> str | None:
    return svc.check_source_name(name) if name else None


@router.get("/engines")
def engines():
    return svc.engines()


@router.post("/browse")
def browse(body: BrowseRequest):
    """Connect read-only and list the tables and views this login can read."""
    return svc.browse(body.connection.plain(), _source(body.source_name))


@router.post("/preview")
def preview(body: PreviewRequest):
    return svc.preview(body.connection.plain(), body.schema_name, body.table, _source(body.source_name))


@router.get("/saved")
def list_saved():
    return svc.list_saved()


@router.put("/saved/{source_name}")
def save(source_name: str, body: SaveRequest):
    return svc.save(source_name, body.connection.plain(), body.schema_name, body.table, body.columns,
                    body.incremental_column, body.refresh_hours, body.on_schedule)


@router.patch("/saved/{source_name}")
def update(source_name: str, body: UpdateRequest):
    return svc.update(source_name, body.on_schedule, body.refresh_hours)


@router.post("/saved/{source_name}/pull", status_code=201)
def pull(source_name: str, body: PullRequest):
    return svc.pull(source_name, body.run_pipeline)


@router.post("/saved/{source_name}/reset-watermark")
def reset_watermark(source_name: str):
    return svc.reset_watermark(source_name)


@router.delete("/saved/{source_name}")
def remove(source_name: str):
    """Forgets the settings and the saved login. The landed data and tables stay."""
    return svc.remove(source_name)


# ---------- the hourly call from GitHub Actions ----------
def cron_allowed(header: str | None) -> bool:
    secret = get_settings().cron_secret.get_secret_value()
    if len(secret) < MIN_CRON_SECRET or not header:
        return False
    return hmac.compare_digest(header.encode(), secret.encode())


@cron_router.post("/db-pulls")
def scheduled_pulls(x_dataflow_cron: str | None = Header(default=None), catalog: str | None = Query(default=None)):
    if not cron_allowed(x_dataflow_cron):
        # 404, not 401: without the secret this endpoint does not exist
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not Found")
    if catalog and not CATALOG_RE.fullmatch(catalog):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid catalog name.")
    use_workspace(None)  # always the app's own workspace
    use_catalog(catalog)
    return svc.run_due()
