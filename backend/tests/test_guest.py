"""Guest mode: a read-only token, enforced by the backend."""
import pytest
from fastapi.testclient import TestClient

from app.core import auth
from app.core.config import get_settings
from app.main import app

PROTECTED_GET = "/api/monitoring/runs/not-a-uuid"  # 400 once past auth, without calling Databricks


def _reset_settings():
    getattr(get_settings, "cache_clear", lambda: None)()


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("APP_PASSWORD", "test-password")
    monkeypatch.setenv("AUTH_SECRET", "x" * 40)
    monkeypatch.setenv("ALLOW_GUEST", "true")
    _reset_settings()
    yield TestClient(app)
    _reset_settings()


def _route(method: str, prefix: str = "/api/") -> str:
    """A real route of this app (from its OpenAPI schema), outside /api/auth and without path parameters."""
    for path, operations in app.openapi()["paths"].items():
        if method.lower() in operations and path.startswith(prefix) and not path.startswith("/api/auth") and "{" not in path:
            return path
    pytest.skip(f"no {method} route under {prefix}")


def _guest_headers(client) -> dict:
    token = client.post("/api/auth/guest").json()["token"]
    return {"Authorization": f"Bearer {token}"}


def test_status_offers_guest_mode(client):
    assert client.get("/api/auth/status").json() == {"auth_required": True, "guest_allowed": True, "connect_allowed": False}


def test_guest_token_has_guest_role_and_short_life(client):
    data = client.post("/api/auth/guest").json()
    assert data["role"] == "guest"
    assert auth.read_token(data["token"])["role"] == "guest"
    assert data["expires_at"] <= auth.create_token()["expires_at"]


def test_guest_can_read(client):
    assert client.get(PROTECTED_GET, headers=_guest_headers(client)).status_code == 400


def test_guest_cannot_write(client):
    response = client.post(_route("POST"), headers=_guest_headers(client), json={})
    assert response.status_code == 403
    assert "read-only" in response.json()["detail"]


def test_guest_cannot_see_databricks_connection(client):
    response = client.get(_route("GET", "/api/databricks"), headers=_guest_headers(client))
    assert response.status_code == 403


def test_guest_mode_off(client, monkeypatch):
    old_guest = _guest_headers(client)
    monkeypatch.setenv("ALLOW_GUEST", "false")
    _reset_settings()
    assert client.post("/api/auth/guest").status_code == 403
    assert client.get(PROTECTED_GET, headers=old_guest).status_code == 401  # old guest tokens stop working


def test_admin_login_has_admin_role(client):
    data = client.post("/api/auth/login", json={"password": "test-password"}).json()
    assert data["role"] == "admin"
    assert auth.read_token(data["token"])["role"] == "admin"


def test_token_without_role_counts_as_admin(client):
    body = auth._b64(b'{"exp": 4102444800}')
    assert auth.read_token(f"{body}.{auth._sign(body)}")["role"] == "admin"


def test_forged_role_is_rejected(client):
    body = auth._b64(b'{"exp": 4102444800, "role": "admin"}')
    assert auth.read_token(f"{body}.not-the-signature") is None
