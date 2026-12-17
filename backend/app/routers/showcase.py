from fastapi import APIRouter, File, Form, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field, SecretStr

from app.core.config import get_settings
from app.services import (
    live_dashboard_service, project_info_service, public_ask_service, showcase_service, showcase_site, vercel_service,
)

router = APIRouter(prefix="/api/showcase", tags=["showcase"])


class ErrorItem(BaseModel):
    problem: str = Field("", max_length=600)
    cause: str = Field("", max_length=600)
    fix: str = Field("", max_length=600)


class TextsRequest(BaseModel):
    sections: dict[str, str] = Field(default_factory=dict)
    errors: list[ErrorItem] = Field(default_factory=list, max_length=showcase_service.MAX_ERRORS)


class VercelConnect(BaseModel):
    token: SecretStr  # hidden in errors and logs; stored only in the Databricks secret scope
    project: str = Field(..., min_length=1, max_length=100)


class AskSettings(BaseModel):
    tables: list[str] = Field(..., min_length=1, max_length=public_ask_service.MAX_TABLES)
    daily_limit: int = Field(100, ge=public_ask_service.DAILY_LIMITS[0], le=public_ask_service.DAILY_LIMITS[1])


def _api_url(request: Request) -> str:
    """This API's public address for the site's question box (PUBLIC_API_URL, else the address it was called on)."""
    configured = get_settings().public_api_url.strip()
    if configured:
        return configured
    proto = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip()
    return f"{proto}://{request.headers.get('host', request.url.netloc)}"


class LiveSettings(BaseModel):
    dashboards: list[str] = Field(..., min_length=1, max_length=live_dashboard_service.MAX_DASHBOARDS)
    refresh_minutes: int = Field(15, ge=1, le=60)


class DeployRequest(BaseModel):
    project: str | None = Field(None, max_length=100)


def _public(data: dict) -> dict:
    return {**data, "fields": [{"key": k, "title": t, "hint": h} for k, t, h in showcase_service.FIELDS],
            "image_kinds": showcase_service.IMAGE_KINDS}


@router.get("")
def get_showcase():
    return _public(showcase_service.load())


@router.put("")
def save_showcase(body: TextsRequest):
    return _public(showcase_service.save_texts(body.sections, [e.model_dump() for e in body.errors]))


@router.get("/drafts")
def drafts():
    """A first version of every section from the saved configs, plus the two diagrams. Saves nothing."""
    facts = showcase_service.facts()
    return {"sections": showcase_service.drafts(project_info_service.get_info(), facts),
            "diagrams": {"pipeline": showcase_service.pipeline_diagram(facts),
                         "model": showcase_service.model_diagram(facts)}}


@router.post("/images", status_code=201)
def add_image(file: UploadFile = File(...), kind: str = Form(...), caption: str = Form("", max_length=200),
              auto_key: str = Form("", max_length=120)):
    data = file.file.read(showcase_service.MAX_IMAGE_BYTES + 1)
    return showcase_service.add_image(data, kind, caption, auto_key)


@router.delete("/images/{image_id}")
def delete_image(image_id: str):
    return _public(showcase_service.delete_image(image_id))


@router.get("/preview")
def preview(request: Request):
    page, _ = showcase_site.build(inline=True, api_url=_api_url(request))
    return {"html": page}


@router.get("/zip")
def download_zip(request: Request):
    archive, filename = showcase_site.build_zip(_api_url(request))
    return Response(archive, media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@router.get("/vercel")
def vercel_status():
    return vercel_service.status()


@router.post("/vercel")
def vercel_connect(body: VercelConnect):
    return vercel_service.connect(body.token.get_secret_value(), body.project)


@router.delete("/vercel")
def vercel_disconnect():
    return vercel_service.disconnect()


@router.post("/deploy")
def deploy(body: DeployRequest, request: Request):
    return vercel_service.deploy(body.project, _api_url(request))


# ---------- "Ask the data" box on the site ----------
@router.get("/ask")
def ask_settings():
    return public_ask_service.settings()


@router.put("/ask")
def ask_enable(body: AskSettings):
    """Turns the question box on (or changes its tables and limit). Deploy the site again to show it."""
    return public_ask_service.enable(body.tables, body.daily_limit)


@router.post("/ask/rotate")
def ask_rotate():
    return public_ask_service.rotate()


@router.delete("/ask")
def ask_disable():
    """Off at once: the deployed site's box answers 'switched off' until it is turned on and deployed again."""
    return public_ask_service.disable()


# ---------- live dashboards on the site ----------
@router.get("/live")
def live_settings():
    return live_dashboard_service.settings()


@router.put("/live")
def live_enable(body: LiveSettings):
    """Turns live dashboards on (or changes them). Deploy the site once to show them; new data needs no deploy."""
    return live_dashboard_service.enable(body.dashboards, body.refresh_minutes)


@router.post("/live/rotate")
def live_rotate():
    return live_dashboard_service.rotate()


@router.delete("/live")
def live_disable():
    """Off at once: the deployed site keeps its last pictures and says live data is switched off."""
    return live_dashboard_service.disable()
