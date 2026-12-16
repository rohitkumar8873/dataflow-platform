import base64
import json

import pytest
from databricks.sdk.errors import NotFound

from app.services import api_source_service as api

PUBLIC = [(2, 1, 6, "", ("93.184.216.34", 443))]


@pytest.fixture
def public_dns(monkeypatch):
    monkeypatch.setattr(api.socket, "getaddrinfo", lambda *a, **k: PUBLIC)


class FakeResponse:
    def __init__(self, body, status=200):
        self.body, self.status_code = body, status

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def iter_content(self, size):
        yield self.body


class FakeSecrets:
    def __init__(self):
        self.store = {}

    def create_scope(self, scope):
        pass

    def put_secret(self, scope, key, string_value):
        self.store[key] = string_value

    def get_secret(self, scope, key):
        if key not in self.store:
            raise NotFound("no secret")
        return type("R", (), {"value": base64.b64encode(self.store[key].encode()).decode()})()


@pytest.fixture
def flow(monkeypatch, public_dns):
    secrets = FakeSecrets()
    client = type("C", (), {"secrets": secrets})()
    monkeypatch.setattr(api.databricks_service, "get_workspace_client", lambda: client)
    monkeypatch.setattr(api, "get_settings", lambda: type("S", (), {"databricks_catalog": "rohit_demo"})())
    calls = {}

    def fake_get(url, headers, **kwargs):
        calls["headers"] = headers
        calls["kwargs"] = kwargs
        return FakeResponse(json.dumps({"result": {"items": [{"id": 1, "geo": {"city": "Pune"}, "tags": ["a"]},
                                                           {"id": 2, "extra": True}]}}).encode())

    monkeypatch.setattr(api.requests, "get", fake_get)
    monkeypatch.setattr(api.upload_service, "save_upload",
                        lambda body, name, source: {"stored_path": f"/Volumes/x/{name}", "csv": body.decode()})
    return secrets, calls


@pytest.mark.parametrize("url", ["http://example.com/x", "example.com/no-scheme", "https://user:pw@example.com/x"])
def test_only_plain_https_urls(url, public_dns):
    with pytest.raises(ValueError):
        api.check_url(url)


@pytest.mark.parametrize("ip", ["127.0.0.1", "10.0.0.5", "169.254.169.254", "192.168.1.2", "::1"])
def test_private_addresses_are_blocked(monkeypatch, ip):
    monkeypatch.setattr(api.socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", (ip, 443))])
    with pytest.raises(ValueError, match="blocked"):
        api.check_url("https://looks-public.example.com/x")


def test_records_path_and_flatten():
    rows = api.pick_records({"result": {"items": [{"a": 1}]}}, "result.items")
    assert rows == [{"a": 1}]
    assert api.flatten({"Geo": {"City": "Pune"}, "tags": [1, 2], "x-y": None}) == \
        {"geo_city": "Pune", "tags": "[1, 2]", "x_y": None}
    with pytest.raises(ValueError, match="not found"):
        api.pick_records({"result": []}, "results")


def test_fetch_lands_a_csv_and_remembers_the_key(flow):
    secrets, calls = flow
    out = api.fetch_to_landing("weather", "https://api.example.com/v1", "result.items", api_key="sk-123")
    assert out["rows"] == 2 and out["used_saved_key"] is False
    assert out["csv"].splitlines()[0] == "id,geo_city,tags,extra"
    assert secrets.store == {"api_rohit_demo_weather": "sk-123"}
    assert calls["headers"]["Authorization"] == "Bearer sk-123"
    assert calls["kwargs"]["allow_redirects"] is False
    assert "sk-123" not in json.dumps(out)


def test_second_fetch_uses_the_saved_key_with_a_custom_header(flow):
    secrets, calls = flow
    secrets.store["api_rohit_demo_weather"] = "sk-saved"
    out = api.fetch_to_landing("weather", "https://api.example.com/v1", "result.items", auth_header="X-API-Key")
    assert calls["headers"]["X-API-Key"] == "sk-saved" and out["used_saved_key"] is True


def test_bad_source_name(flow):
    with pytest.raises(ValueError, match="Source name"):
        api.fetch_to_landing("Bad Name", "https://api.example.com/v1")


def test_fetch_finds_records_without_a_path(flow):
    out = api.fetch_to_landing("weather", "https://api.example.com/v1")
    assert out["rows"] == 2 and out["plan"]["path"] == "result.items"


def test_detect_uses_the_ai_plan_and_falls_back(flow, monkeypatch):
    from app.services import ai_config_service

    monkeypatch.setattr(ai_config_service, "_chat", lambda system, user: '{"layout": "rows", "path": "result.items"}')
    out = api.detect("weather", "https://api.example.com/v1")
    assert out["ai_used"] and out["rows"] == 2 and out["preview"][0]["geo_city"] == "Pune"

    def broken(system, user):
        raise RuntimeError("endpoint down")

    monkeypatch.setattr(ai_config_service, "_chat", broken)
    out = api.detect("weather", "https://api.example.com/v1")
    assert not out["ai_used"] and "rules" in out["note"] and out["plan"]["path"] == "result.items"
