import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.core.errors import register_exception_handlers
from app.core.logging_config import setup_logging
from app.routers import databricks, health, uploads, sources, bronze, silver, gold,dashboards, ai,monitoring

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

app.include_router(health.router)
app.include_router(databricks.router)
app.include_router(uploads.router)
app.include_router(sources.router)
app.include_router(bronze.router)
app.include_router(silver.router)
app.include_router(gold.router)
app.include_router(dashboards.router)
app.include_router(ai.router)
app.include_router(monitoring.router)
logger.info("%s v%s started (environment=%s)", settings.app_name, settings.app_version, settings.environment)


@app.get("/", tags=["Root"])
def root():
    return {"message": f"{settings.app_name} is running", "docs": "/docs"}