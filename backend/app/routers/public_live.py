"""Live dashboards on the showcase website (public, no login: the site's live token is the key).

Like the question box: a plain-text POST, so browsers make no CORS preflight and the token never sits in a URL
(or in server logs). Every answer carries Access-Control-Allow-Origin: * because the site can live on any host.
"""
import json
import logging

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response

from app.core.auth import CATALOG_RE
from app.core.config import use_catalog
from app.core.workspace import use_workspace
from app.services import live_dashboard_service as svc

router = APIRouter(prefix="/api/public", tags=["public"])
logger = logging.getLogger(__name__)
OPEN = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type", "Cache-Control": "no-store"}
MAX_BODY = 500


def _answer(status: int, body: dict) -> JSONResponse:
    return JSONResponse(body, status_code=status, headers=OPEN)


@router.options("/live/{catalog}")
def live_preflight(catalog: str):
    return Response(status_code=204, headers=OPEN)


@router.post("/live/{catalog}")
async def live(catalog: str, request: Request):
    if not CATALOG_RE.fullmatch(catalog):
        return _answer(404, {"detail": svc.NOT_FOUND})
    raw = await request.body()
    try:
        body = json.loads(raw) if len(raw) <= MAX_BODY else None
    except ValueError:
        body = None
    if not isinstance(body, dict):
        return _answer(400, {"detail": "Send JSON with token."})
    use_workspace(None)  # always the app's own workspace, like shared dashboards
    use_catalog(catalog)
    try:
        return _answer(200, svc.public_data(str(body.get("token") or "")))
    except svc.LiveNotFound as exc:
        return _answer(404, {"detail": str(exc)})
    except Exception:  # noqa: BLE001 - never show a stack trace or workspace details to the public
        logger.exception("public live dashboards failed")
        return _answer(500, {"detail": "Live data could not be loaded. Try again in a minute."})
