"""The question box on the showcase website (public, no login: the site's ask token is the key).

The site sends a plain-text POST, so browsers make no CORS preflight. Every answer, errors included, carries
Access-Control-Allow-Origin: * because the site can live on any host (Vercel, a zip on another host).
No cookies or credentials are involved; the token only allows asking about the shared Gold tables.
"""
import json
import logging

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response

from app.core.auth import CATALOG_RE
from app.core.config import use_catalog
from app.core.workspace import use_workspace
from app.services import public_ask_service as svc

router = APIRouter(prefix="/api/public", tags=["public"])
logger = logging.getLogger(__name__)
OPEN = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type", "Cache-Control": "no-store"}
MAX_BODY = 2000


def _answer(status: int, body: dict) -> JSONResponse:
    return JSONResponse(body, status_code=status, headers=OPEN)


def _visitor(request: Request) -> str:
    # Render adds the caller's address at the end of X-Forwarded-For; earlier entries can be made up
    forwarded = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]
    return forwarded[-1] if forwarded else (request.client.host if request.client else "unknown")


@router.options("/ask/{catalog}")
def ask_preflight(catalog: str):
    return Response(status_code=204, headers=OPEN)


@router.post("/ask/{catalog}")
async def ask(catalog: str, request: Request):
    if not CATALOG_RE.fullmatch(catalog):
        return _answer(404, {"detail": svc.NOT_FOUND})
    raw = await request.body()
    try:
        body = json.loads(raw[: MAX_BODY + 1]) if len(raw) <= MAX_BODY else None
    except ValueError:
        body = None
    if not isinstance(body, dict):
        return _answer(400, {"detail": "Send JSON with token and question."})
    use_workspace(None)  # always the app's own workspace, like shared dashboards
    use_catalog(catalog)
    try:
        return _answer(200, svc.ask(str(body.get("token") or ""), str(body.get("question") or ""), _visitor(request)))
    except svc.AskNotFound as exc:
        return _answer(404, {"detail": str(exc)})
    except svc.AskLimited as exc:
        return _answer(429, {"detail": str(exc)})
    except ValueError as exc:
        return _answer(400, {"detail": str(exc)})
    except Exception:  # noqa: BLE001 - never show a stack trace or workspace details to the public
        logger.exception("public ask failed")
        return _answer(500, {"detail": "Something went wrong. Try again in a minute."})
