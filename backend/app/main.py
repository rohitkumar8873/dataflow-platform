import logging

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.auth import require_auth
from app.core.config import get_settings
from app.core.errors import register_exception_handlers
from app.core.logging_config import setup_logging
from app.routers import auth, databricks, health, uploads, sources, bronze, silver, gold, dashboards, ai, monitoring
from app.routers import setup as setup_router
from app.core.errors import register_error_handlers
from app.routers import ai_suggest as ai_suggest_router
from app.routers import api_sources as api_sources_router
from app.routers import github as github_router
from app.routers import builder as builder_router
from app.routers import lineage as lineage_router
from app.routers import schedule as schedule_router
from app.routers import alerts as alerts_router
from app.routers import shares as shares_router
from app.routers import project as project_router
from app.routers import showcase as showcase_router
from app.routers import public_ask as public_ask_router
from app.routers import public_live as public_live_router
from app.routers import bi as bi_router
from app.routers import public_bi as public_bi_router
from app.routers import db_sources as db_sources_router
from app.routers import sql_editor as sql_editor_router

settings = get_settings()
setup_logging()
logger = logging.getLogger(__name__)

app = FastAPI(
    title=settings.app_name,
    description="Backend for the DataFlow self-service data engineering platform",
    version=settings.app_version,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

register_exception_handlers(app)

# Open routes: the health check (Render uses it) and the login itself.
app.include_router(health.router)
app.include_router(auth.router)

# Everything else needs a valid token once APP_PASSWORD is set.
protected = [Depends(require_auth)]
app.include_router(databricks.router, dependencies=protected)
app.include_router(uploads.router, dependencies=protected)
app.include_router(sources.router, dependencies=protected)
app.include_router(api_sources_router.router, dependencies=protected)
app.include_router(db_sources_router.router, dependencies=protected)
app.include_router(sql_editor_router.router, dependencies=protected)
app.include_router(github_router.router, dependencies=protected)
app.include_router(bronze.router, dependencies=protected)
app.include_router(setup_router.router, dependencies=protected)
app.include_router(ai_suggest_router.router, dependencies=protected)
app.include_router(silver.router, dependencies=protected)
app.include_router(gold.router, dependencies=protected)
app.include_router(dashboards.router, dependencies=protected)
app.include_router(ai.router, dependencies=protected)
app.include_router(monitoring.router, dependencies=protected)
app.include_router(builder_router.router, dependencies=protected)
app.include_router(lineage_router.router, dependencies=protected)
app.include_router(schedule_router.router, dependencies=protected)
app.include_router(alerts_router.router, dependencies=protected)
app.include_router(project_router.router, dependencies=protected)
app.include_router(showcase_router.router, dependencies=protected)
app.include_router(bi_router.router, dependencies=protected)
app.include_router(shares_router.router)  # carries its own require_auth
app.include_router(shares_router.public_router)  # no login: the link's token is the key
app.include_router(public_ask_router.router)  # no login: the showcase site's ask token is the key
app.include_router(public_live_router.router)  # no login: the showcase site's live token is the key
app.include_router(public_bi_router.router)  # no login: one-hour tokens for dashboards ticked 'on site' only
app.include_router(db_sources_router.cron_router)  # no login: the CRON_SECRET header is the key

logger.info(
    "%s v%s started (environment=%s, login=%s)",
    settings.app_name, settings.app_version, settings.environment,
    "on" if settings.app_password else "off",
)


@app.get("/", tags=["Root"])
def root():
    return {"message": f"{settings.app_name} is running", "docs": "/docs"}

register_error_handlers(app)
