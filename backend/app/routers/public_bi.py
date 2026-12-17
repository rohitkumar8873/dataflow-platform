"""Live Databricks dashboards on the showcase website (public, no login).

The site asks for a one-hour token that can only show one published dashboard the owner ticked "on site".
A plain GET, so browsers make no CORS preflight; every answer carries Access-Control-Allow-Origin: * because
the site can live on any host. No cookies or credentials are involved.
"""
import logging

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.core.auth import CATALOG_RE
from app.core.config import use_catalog
from app.core.workspace import use_workspace
from app.routers.public_ask import _visitor
from app.services import bi_embed_service as svc

router = APIRouter(prefix="/api/public/bi", tags=["public"])
logger = logging.getLogger(__name__)
OPEN = {"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"}


def _answer(status: int, body: dict) -> JSONResponse:
    return JSONResponse(body, status_code=status, headers=OPEN)


@router.get("/{catalog}/{dashboard_id}")
def embed(catalog: str, dashboard_id: str, request: Request):
    if not CATALOG_RE.fullmatch(catalog):
        return _answer(404, {"detail": svc.NOT_FOUND})
    use_workspace(None)  # always the app's own workspace, like shared dashboards
    use_catalog(catalog)
    try:
        return _answer(200, svc.public_embed(dashboard_id, _visitor(request)))
    except svc.EmbedNotFound as exc:
        return _answer(404, {"detail": str(exc)})
    except svc.EmbedLimited as exc:
        return _answer(429, {"detail": str(exc)})
    except ValueError:
        logger.warning("public dashboard embed refused for %s", dashboard_id)
        return _answer(503, {"detail": "This dashboard can't be shown right now."})
    except Exception:  # noqa: BLE001 - never show a stack trace or workspace details to the public
        logger.exception("public dashboard embed failed")
        return _answer(500, {"detail": "Something went wrong. Try again in a minute."})
