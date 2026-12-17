"""Connect your own Databricks: sealed sessions, per-request workspace, and the /connect endpoint."""
from types import SimpleNamespace

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

import app.core.auth as auth
import app.routers.auth as auth_router
from app.core.workspace import Workspace, current_workspace, unseal
from app.main import app as real_app

SECRET = "s" * 40
PAT = "dapi" + "x" * 32
WS = Workspace(host="https://dbc-1234abcd-5678.cloud.databricks.com", token=PAT, warehouse_id="abcdef1234567890")

# A tiny app with the same dependency. The route is sync on purpose: it runs in a worker thread, like ours.
mini = FastAPI(dependencies=[Depends(auth.require_auth)])


@mini.get("/whoami")
def whoami():
    ws = current_workspace()
    return {"host": ws.host if ws else None}


@mini.post("/write")
def write():
    return {"ok": True}


client = TestClient(mini)
api = TestClient(real_app)


@pytest.fixture
def settings(monkeypatch):
    s = SimpleNamespace(app_password="pw", auth_secret=SECRET, auth_token_hours=12, allow_guest=False,
                        guest_token_hours=2, allow_connect=True, connect_token_hours=8)
    monkeypatch.setattr(auth, "get_settings", lambda: s)
    return s


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def user_token() -> str:
    return auth.create_token(role=auth.USER, ws=WS)["token"]


def test_user_token_carries_sealed_workspace(settings):
    token = user_token()
    assert PAT not in token  # the access token is encrypted, not just encoded
    claims = auth.read_token(token)
    assert claims["role"] == "user"
    assert unseal(claims["ws"], SECRET) == WS


def test_request_runs_on_connected_workspace(settings):
    assert client.get("/whoami", headers=bearer(user_token())).json() == {"host": WS.host}
    assert client.post("/write", headers=bearer(user_token())).status_code == 200  # not read-only


def test_admin_request_uses_server_workspace(settings):
    admin = auth.create_token()["token"]
    assert client.get("/whoami", headers=bearer(admin)).json() == {"host": None}


def test_workspace_does_not_leak_between_requests(settings):
    client.get("/whoami", headers=bearer(user_token()))
    admin = auth.create_token()["token"]
    assert client.get("/whoami", headers=bearer(admin)).json() == {"host": None}


def test_switching_connect_off_ends_sessions(settings):
    token = user_token()
    settings.allow_connect = False
    r = client.get("/whoami", headers=bearer(token))
    assert r.status_code == 401 and "Connect again" in r.json()["detail"]


def test_user_token_works_when_login_is_off(settings):
    settings.app_password = ""
    assert client.get("/whoami", headers=bearer(user_token())).json() == {"host": WS.host}
    assert client.get("/whoami").json() == {"host": None}  # no token: the server's workspace, as before


def test_connect_switched_off(settings):
    settings.allow_connect = False
    r = api.post("/api/auth/connect", json={"host": WS.host, "token": PAT, "warehouse_id": WS.warehouse_id})
    assert r.status_code == 403


@pytest.mark.parametrize("host", ["https://evil.com", "dbc-1.cloud.databricks.com.evil.com", "http://169.254.169.254"])
def test_connect_refuses_other_hosts(settings, host):
    r = api.post("/api/auth/connect", json={"host": host, "token": PAT, "warehouse_id": WS.warehouse_id})
    assert r.status_code == 400 and "workspace URL" in r.json()["detail"]


def test_connect_success_returns_user_session(settings, monkeypatch):
    monkeypatch.setattr(auth_router, "check_connection", lambda ws: {"user": "me@example.com", "warehouse": "Starter"})
    r = api.post("/api/auth/connect", json={"host": "dbc-1234abcd-5678.cloud.databricks.com", "token": PAT,
                                            "warehouse_id": WS.warehouse_id})
    assert r.status_code == 200
    body = r.json()
    assert body["role"] == "user" and body["warehouse"] == "Starter" and body["host"] == WS.host
    assert PAT not in r.text  # the response never echoes the access token


def test_connect_reports_failed_test(settings, monkeypatch):
    def fail(ws):
        raise RuntimeError("Invalid access token.")
    monkeypatch.setattr(auth_router, "check_connection", fail)
    r = api.post("/api/auth/connect", json={"host": WS.host, "token": PAT, "warehouse_id": WS.warehouse_id})
    assert r.status_code == 400 and r.json()["detail"] == "Could not connect: Invalid access token."


def test_connect_explains_a_token_with_limited_scopes(settings, monkeypatch):
    def fail(ws):
        raise RuntimeError("Provided access token has scope(s) [sql:restricted-query] that cannot send a GET request "
                           "to this endpoint [ReqId: x]. Config: host=https://dbc-1.cloud.databricks.com")
    monkeypatch.setattr(auth_router, "check_connection", fail)
    r = api.post("/api/auth/connect", json={"host": WS.host, "token": PAT, "warehouse_id": WS.warehouse_id})
    detail = r.json()["detail"]
    assert r.status_code == 400 and '"Other APIs"' in detail and "Full access" in detail and "Config:" not in detail
