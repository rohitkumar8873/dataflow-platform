"""Databricks AI/BI dashboards embedded live in the app (login needed). The public site uses public_bi.py."""
from fastapi import APIRouter
from pydantic import BaseModel, Field, SecretStr

from app.services import bi_embed_service as svc

router = APIRouter(prefix="/api/bi", tags=["bi"])


class AddRequest(BaseModel):
    ref: str = Field(..., min_length=32, max_length=500)  # the dashboard's link or its ID
    title: str = Field("", max_length=80)
    description: str = Field("", max_length=300)
    gold_tables: list[str] = Field(default_factory=list, max_length=20)
    on_site: bool = True


class UpdateRequest(BaseModel):
    title: str | None = Field(None, max_length=80)
    description: str | None = Field(None, max_length=300)
    gold_tables: list[str] | None = Field(None, max_length=20)
    on_site: bool | None = None
    page_id: str | None = Field(None, max_length=64)


class ConnectRequest(BaseModel):
    client_id: str = Field(..., min_length=20, max_length=64)
    secret: SecretStr  # hidden in errors and logs; stored only in the Databricks secret scope


@router.get("")
def list_dashboards():
    return svc.status()


@router.get("/available")
def available():
    return {"dashboards": svc.available()}


@router.post("", status_code=201)
def add(body: AddRequest):
    return svc.add(body.ref, body.title, body.description, body.gold_tables, body.on_site)


# /connect is declared before /{dashboard_id}, so DELETE /connect never reads "connect" as an ID
@router.post("/connect")
def connect(body: ConnectRequest):
    return svc.connect(body.client_id, body.secret.get_secret_value())


@router.delete("/connect")
def disconnect():
    return svc.disconnect()


@router.put("/{dashboard_id}")
def update(dashboard_id: str, body: UpdateRequest):
    return svc.update(dashboard_id, body.model_dump())


@router.delete("/{dashboard_id}")
def remove(dashboard_id: str):
    return svc.remove(dashboard_id)


@router.get("/{dashboard_id}/embed")
def embed(dashboard_id: str):
    try:
        return svc.embed(dashboard_id, "dataflow-app")
    except svc.EmbedNotFound as exc:
        raise ValueError(str(exc)) from exc
