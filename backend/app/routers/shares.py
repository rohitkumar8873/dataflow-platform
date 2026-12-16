"""Dashboard links: make, list and revoke them (logged in), and open one (public, no login)."""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.core.auth import CATALOG_RE, require_auth
from app.core.config import use_catalog
from app.core.workspace import use_workspace
from app.services import share_service

router = APIRouter(prefix="/api/dashboards", tags=["dashboards"], dependencies=[Depends(require_auth)])
public_router = APIRouter(prefix="/api/public", tags=["public"])


class ShareRequest(BaseModel):
    days: Literal[1, 7, 30] = 7


@router.get("/{name}/shares")
def list_shares(name: str):
    return share_service.list_shares(name)


@router.post("/{name}/shares", status_code=201)
def create_share(name: str, body: ShareRequest):
    """Makes a read-only link. The token is in this answer only; it is not stored and can't be shown again."""
    return share_service.create_share(name, body.days)


@router.delete("/{name}/shares/{share_id}")
def revoke_share(name: str, share_id: str):
    return share_service.revoke_share(name, share_id)


@public_router.get("/dashboards/{catalog}/{token}")
def open_shared_dashboard(catalog: str, token: str):
    """A shared dashboard with its chart data. Always the app's own workspace, in the link's catalog."""
    if not CATALOG_RE.fullmatch(catalog):
        raise HTTPException(404, share_service.NOT_FOUND)
    use_workspace(None)
    use_catalog(catalog)
    try:
        return share_service.public_dashboard(token)
    except share_service.ShareNotFound as exc:
        raise HTTPException(404, str(exc)) from exc
