"""Login and tokens. Settings are faked, so no real password or secret is needed."""
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.core import auth
from app.main import app

client = TestClient(app)
PASSWORD = "correct horse battery staple"
PROTECTED = "/api/monitoring/runs/not-a-uuid"  # rejected by the id check before Databricks is called


@pytest.fixture
def login_on(monkeypatch):
    settings = SimpleNamespace(allow_guest=False, guest_token_hours=2, allow_connect=False, connect_token_hours=8, app_password=PASSWORD, auth_secret="s" * 40, auth_token_hours=12)
    monkeypatch.setattr(auth, "get_settings", lambda: settings)


def login(password: str):
    return client.post("/api/auth/login", json={"password": password})


# ---------- tokens ----------

def test_token_round_trip(login_on):
    assert auth.verify_token(auth.create_token()["token"])


def test_expired_token_is_refused(login_on):
    token = auth.create_token(now=1_000_000)["token"]
    assert not auth.verify_token(token, now=1_000_000 + 13 * 3600)


@pytest.mark.parametrize("token", ["", "abc", "a.b.c", "eyJleHAiOiA5OTk5OTk5OTk5fQ.forged-signature"])
def test_garbage_and_forged_tokens_are_refused(login_on, token):
    assert not auth.verify_token(token)


def test_changing_the_expiry_breaks_the_signature(login_on):
    _, signature = auth.create_token()["token"].split(".")
    longer = auth._b64(b'{"exp": 99999999999}')
    assert not auth.verify_token(f"{longer}.{signature}")


def test_short_secret_is_rejected(monkeypatch):
    monkeypatch.setattr(auth, "get_settings",
                        lambda: SimpleNamespace(allow_guest=False, guest_token_hours=2, allow_connect=False, connect_token_hours=8, app_password="x", auth_secret="short", auth_token_hours=12))
    with pytest.raises(RuntimeError, match="AUTH_SECRET"):
        auth.create_token()


# ---------- API ----------

def test_status_says_login_is_required(login_on):
    assert client.get("/api/auth/status").json() == {"auth_required": True, "guest_allowed": False, "connect_allowed": False}


def test_wrong_password_is_401(login_on, monkeypatch):
    monkeypatch.setattr("app.routers.auth.time.sleep", lambda seconds: None)  # skip the 1s delay
    assert login("wrong").status_code == 401


def test_protected_route_needs_a_token(login_on):
    assert client.get(PROTECTED).status_code == 401


def test_protected_route_works_with_a_token(login_on):
    token = login(PASSWORD).json()["token"]
    response = client.get(PROTECTED, headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 400  # got past the login check; refused by the id check instead


def test_health_stays_open(login_on):
    assert client.get("/api/health").status_code == 200