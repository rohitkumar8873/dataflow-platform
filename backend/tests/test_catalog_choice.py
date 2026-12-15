"""Choose your catalog: X-DataFlow-Catalog switches every setting for that request only."""
from types import SimpleNamespace

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

import app.core.auth as auth
from app.core import config
from app.services import setup_service

mini = FastAPI(dependencies=[Depends(auth.require_auth)])


@mini.get("/which")
def which():  # sync on purpose, like the real routes
    s = config.get_settings()
    return {"catalog": s.databricks_catalog, "pipeline": s.databricks_bronze_pipeline_name}


client = TestClient(mini)
BASE = config._base_settings()


@pytest.fixture
def settings(monkeypatch):
    s = SimpleNamespace(app_password="pw", auth_secret="s" * 40, auth_token_hours=12, allow_guest=True,
                        guest_token_hours=2, allow_connect=False, connect_token_hours=8)
    monkeypatch.setattr(auth, "get_settings", lambda: s)
    yield s
    config.use_catalog(None)


def headers(role=auth.ADMIN, catalog=None):
    h = {"Authorization": f"Bearer {auth.create_token(role=role)['token']}"}
    if catalog:
        h["X-DataFlow-Catalog"] = catalog
    return h


def test_header_switches_catalog_and_pipeline(settings):
    assert client.get("/which", headers=headers(catalog="rohit")).json() == {
        "catalog": "rohit", "pipeline": f"{BASE.databricks_bronze_pipeline_name}_rohit"}


def test_no_header_keeps_the_default(settings):
    assert client.get("/which", headers=headers()).json()["catalog"] == BASE.databricks_catalog


def test_default_name_returns_the_same_settings(settings):
    body = client.get("/which", headers=headers(catalog=BASE.databricks_catalog)).json()
    assert body["pipeline"] == BASE.databricks_bronze_pipeline_name  # the existing pipeline, unchanged


def test_guests_always_use_the_default(settings):
    assert client.get("/which", headers=headers(auth.GUEST, "rohit")).json()["catalog"] == BASE.databricks_catalog


@pytest.mark.parametrize("bad", ["a;b", "x y", "`cat`", "1abc"])
def test_invalid_names_are_refused(settings, bad):
    assert client.get("/which", headers=headers(catalog=bad)).status_code == 400


def test_choice_does_not_leak_into_the_next_request(settings):
    client.get("/which", headers=headers(catalog="rohit"))
    assert client.get("/which", headers=headers()).json()["catalog"] == BASE.databricks_catalog


def test_setup_plan_follows_the_catalog():
    config.use_catalog("rohit")
    try:
        assert all("rohit" in sql for step in setup_service.plan() for sql in step["statements"])
        assert config.get_settings().landing_volume_path.startswith("/Volumes/rohit/")
    finally:
        config.use_catalog(None)
