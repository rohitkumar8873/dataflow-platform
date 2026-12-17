from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field, SecretStr

from app.services import project_info_service, showcase_service, showcase_site, vercel_service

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
def preview():
    page, _ = showcase_site.build(inline=True)
    return {"html": page}


@router.get("/zip")
def download_zip():
    archive, filename = showcase_site.build_zip()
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
def deploy(body: DeployRequest):
    return vercel_service.deploy(body.project)
