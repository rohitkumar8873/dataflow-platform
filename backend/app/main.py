from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.routers import health

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    description="Backend for the DataFlow self-service data engineering platform",
    version=settings.app_version,
)

# Allow the React frontend (different origin) to call this API from the browser
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register module routers
app.include_router(health.router)


@app.get("/", tags=["Root"])
def root():
    return {"message": f"{settings.app_name} is running", "docs": "/docs"}