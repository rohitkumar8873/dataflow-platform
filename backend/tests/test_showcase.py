"""Showcase website: stored texts, drafts from configs, diagrams, the generated page, images and Vercel deploy."""
import io
import json
import zipfile

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import project_info_service, showcase_service as sc, showcase_site, vercel_service, github_service

FACTS = {
    "catalog": "rohit_demo",
    "lineage": {
        "nodes": [
            {"id": "source:orders", "layer": "source", "name": "orders", "details": {"kind": "file"}},
            {"id": "bronze:orders", "layer": "bronze", "name": "orders", "details": {}},
            {"id": "silver:orders", "layer": "silver", "name": "orders", "details": {}},
            {"id": "silver:demo1.customers", "layer": "silver", "name": "demo1.customers",
             "details": {"external": True, "catalog": "demo1"}},
            {"id": "gold:orders_by_city", "layer": "gold", "name": "orders_by_city", "details": {}},
        ],
        "edges": [{"from": "source:orders", "to": "bronze:orders"}, {"from": "bronze:orders", "to": "silver:orders"},
                  {"from": "silver:orders", "to": "gold:orders_by_city"},
                  {"from": "silver:demo1.customers", "to": "gold:orders_by_city"}],
    },
    "bronze": [{"source_name": "orders", "file_format": "csv", "target_table": "rohit_demo.bronze.orders"}],
    "silver": [{"source_name": "orders", "config": {"primary_keys": ["order_id"], "expectations": [
        {"name": "qty_positive", "condition": "quantity > 0", "action": "drop"}]}}],
    "gold": [{"gold_name": "orders_by_city", "config": {
        "base": "orders", "join": {"source": "customers", "catalog": "demo1", "left_key": "customer_id",
                                   "right_key": "customer_id", "how": "left"},
        "group_by": ["city"], "measures": [{"name": "orders", "func": "count", "column": "order_id"}]}}],
    "dashboards": [],
    "silver_tables": [{"name": "orders", "columns": [{"name": "order_id", "type": "string"},
                                                     {"name": "quantity", "type": "decimal(10,2)"},
                                                     {"name": "_ingested_at", "type": "timestamp"}]}],
}


@pytest.fixture
def store(monkeypatch):
    rows = {}
    monkeypatch.setattr(project_info_service, "get_raw", lambda key: rows.get(key))
    monkeypatch.setattr(project_info_service, "put_raw", lambda key, value, ensured=False: rows.__setitem__(key, value))
    monkeypatch.setattr(project_info_service, "get_info",
                        lambda: {"catalog": "rohit_demo", "name": "Retail <sales>", "tagline": "Daily", "named": True})
    monkeypatch.setattr(sc, "facts", lambda: FACTS)
    return rows


def test_texts_are_cleaned_and_checked(store):
    data = sc.save_texts({"agenda": "  Sell more \r\n", "in_scope": "- a\n- b"},
                         [{"problem": "Wrong types", "cause": "", "fix": "Cast in Silver"}, {"problem": " "}])
    assert data["sections"]["agenda"] == "Sell more"
    assert data["errors"] == [{"problem": "Wrong types", "cause": "", "fix": "Cast in Silver"}]
    assert json.loads(store["showcase"])["sections"]["in_scope"] == "- a\n- b"
    with pytest.raises(ValueError, match="Unknown section"):
        sc.save_texts({"evil": "x"}, [])
    with pytest.raises(ValueError, match="at most"):
        sc.save_texts({"agenda": "x" * 5000}, [])


def test_text_to_html_escapes_and_makes_lists():
    out = showcase_site.text_to_html("Intro <b>\n- one\n- two & three\n\n1. first\n2. second")
    assert "&lt;b&gt;" in out and "<b>" not in out
    assert "<ul><li>one</li><li>two &amp; three</li></ul>" in out
    assert "<ol><li>first</li><li>second</li></ol>" in out


def test_drafts_come_from_the_configs(store):
    drafts = sc.drafts({"name": "Retail"}, FACTS)
    assert set(drafts) == set(sc.FIELD_KEYS)
    assert "orders" in drafts["data_ingestion"] and "Auto Loader" in drafts["data_ingestion"]
    assert "joined with demo1.customers on customer_id = customer_id" in drafts["transformations"]
    assert "qty_positive" in drafts["data_quality"] and "drop" in drafts["data_quality"]


def test_diagrams(store):
    flow = sc.pipeline_diagram(FACTS)
    assert flow.startswith("flowchart LR") and 'subgraph gold_layer["Gold"]' in flow
    assert "demo1.customers (demo1)" in flow and "n0 --> n1" in flow
    model = sc.model_diagram(FACTS)
    assert model.startswith("erDiagram")
    assert "decimal quantity" in model and "_ingested_at" not in model
    assert 'SILVER_orders }o--o| SILVER_demo1_customers : "customer_id = customer_id"' in model
    assert "SILVER_orders ||--o{ GOLD_orders_by_city" in model
    assert sc.pipeline_diagram({**FACTS, "lineage": {"nodes": [], "edges": []}}) == ""


def test_page_has_filled_sections_only_and_is_escaped(store):
    sc.save_texts({"agenda": "Agenda text", "business_problem": "", "security_notes": "- keys in secrets"},
                  [{"problem": "Pipeline <failed>", "cause": "c", "fix": "f"}])
    page, files = showcase_site.build(inline=True)
    assert "Retail &lt;sales&gt;" in page and "Retail <sales>" not in page
    assert 'href="#overview"' in page and 'href="#challenges"' in page and 'href="#security"' in page
    assert 'href="#scope"' not in page  # nothing written there
    assert "Pipeline &lt;failed&gt;" in page and 'class="mermaid"' in page
    assert files == {}


def test_page_refuses_token_like_text(store):
    sc.save_texts({"agenda": "my token dapi0123456789abcdef0123"}, [])
    with pytest.raises(ValueError, match="token"):
        showcase_site.build(inline=False)


class FakeFiles:
    def __init__(self):
        self.saved = {}

    def create_directory(self, path):
        pass

    def upload(self, path, stream, overwrite=False):
        self.saved[path] = stream.read()

    def download(self, path):
        return type("D", (), {"contents": io.BytesIO(self.saved[path])})()

    def delete(self, path):
        self.saved.pop(path)


PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 20


def test_images_are_checked_stored_and_put_in_the_zip(store, monkeypatch):
    files = FakeFiles()
    monkeypatch.setattr(sc.databricks_service, "get_workspace_client", lambda: type("W", (), {"files": files})())
    with pytest.raises(ValueError, match="PNG, JPG or WebP"):
        sc.add_image(b"GIF89a....", "page", "")
    with pytest.raises(ValueError, match="kind"):
        sc.add_image(PNG, "selfie", "")
    with pytest.raises(ValueError, match="3 MB"):
        sc.add_image(PNG + b"0" * sc.MAX_IMAGE_BYTES, "page", "")
    image = sc.add_image(PNG, "dashboard", "Sales by city")
    assert image["file"].endswith(".png") and any(p.endswith("/_showcase/" + image["file"]) for p in files.saved)

    page, _ = showcase_site.build(inline=True)
    assert "Sales by city" in page and "base64," in page
    archive, name = showcase_site.build_zip()
    names = zipfile.ZipFile(io.BytesIO(archive)).namelist()
    assert name == "retail-sales-showcase.zip"
    assert "retail-sales-showcase/index.html" in names and f"retail-sales-showcase/img/{image['file']}" in names

    sc.delete_image(image["id"])
    assert sc.load()["images"] == [] and files.saved == {}


def test_vercel_name_rules():
    assert sc.check_vercel_name(" Retail-Showcase ") == "retail-showcase"
    for bad in ("", "-x", "a b", "a---b", "x" * 101):
        with pytest.raises(ValueError):
            sc.check_vercel_name(bad)


def test_deploy_uploads_files_then_one_production_deployment(store, monkeypatch):
    secrets = {}
    monkeypatch.setattr(github_service, "_put", lambda name, value: secrets.__setitem__(name, value))
    monkeypatch.setattr(github_service, "_get", lambda name: secrets.get(name))
    calls = []

    def fake_call(method, path, token, ok=(200, 201), **kwargs):
        calls.append((method, path, kwargs))
        assert token == "vercel-secret"
        if path == "/v2/user":
            return {"user": {"username": "rohit"}}
        if path.startswith("/v13/deployments?"):
            return {"id": "dpl_1", "readyState": "READY", "alias": ["retail-showcase.vercel.app"]}
        return {}
    monkeypatch.setattr(vercel_service, "_call", fake_call)

    with pytest.raises(ValueError, match="Connect Vercel"):
        vercel_service.deploy()
    assert vercel_service.connect(" vercel-secret ", "Retail-Showcase")["account"] == "rohit"
    assert vercel_service.status() == {"connected": True, "project": "retail-showcase", "last_url": ""}

    sc.save_texts({"agenda": "Hello"}, [])
    out = vercel_service.deploy()
    assert out["url"] == "https://retail-showcase.vercel.app" and out["state"] == "READY"
    uploads = [c for c in calls if c[1] == "/v2/files"]
    body = [c for c in calls if c[1].startswith("/v13/deployments?")][0][2]["json"]
    assert len(uploads) == len(body["files"]) == 2  # index.html and README.md
    assert body["target"] == "production" and body["name"] == "retail-showcase"
    assert all("sha" in f and "data" not in f for f in body["files"])
    assert "vercel-secret" not in json.dumps(body) and "vercel-secret" not in store["showcase"]
    assert vercel_service.status()["last_url"] == "https://retail-showcase.vercel.app"


def test_routes_never_return_the_token(store, monkeypatch):
    monkeypatch.setattr(github_service, "_put", lambda name, value: None)
    monkeypatch.setattr(github_service, "_get", lambda name: "vercel-secret")
    monkeypatch.setattr(vercel_service, "_call", lambda *a, **k: {"user": {"username": "rohit"}})
    client = TestClient(app)
    assert client.put("/api/showcase", json={"sections": {"agenda": "Hi"}, "errors": []}).status_code == 200
    got = client.get("/api/showcase").json()
    assert got["sections"]["agenda"] == "Hi" and got["fields"][0]["key"] == "agenda"
    assert "vercel-secret" not in client.post("/api/showcase/vercel", json={"token": "vercel-secret", "project": "my-site"}).text
    assert client.get("/api/showcase/vercel").json() == {"connected": True, "project": "my-site", "last_url": ""}
    assert "flowchart LR" in client.get("/api/showcase/drafts").json()["diagrams"]["pipeline"]
    assert client.get("/api/showcase/preview").json()["html"].startswith("<!DOCTYPE html>")
    assert client.put("/api/showcase", json={"sections": {"nope": "x"}}).status_code == 400


def test_a_new_capture_replaces_the_old_one(store, monkeypatch):
    files = FakeFiles()
    monkeypatch.setattr(sc.databricks_service, "get_workspace_client", lambda: type("W", (), {"files": files})())
    first = sc.add_image(PNG, "pipeline", "Pipeline", "pipeline")
    mine = sc.add_image(PNG, "page", "My screenshot")
    again = sc.add_image(PNG, "pipeline", "Pipeline", "PIPELINE")
    images = sc.load()["images"]
    assert [i["id"] for i in images] == [again["id"], mine["id"]]  # same place, old file gone
    assert again["auto_key"] == "pipeline" and "auto_key" not in mine
    assert not any(p.endswith(first["file"]) for p in files.saved) and len(files.saved) == 2
    sc.add_image(PNG, "dashboard", "Dashboard: sales", "dashboard:sales")
    assert len(sc.load()["images"]) == 3
    with pytest.raises(ValueError, match="auto_key"):
        sc.add_image(PNG, "dashboard", "", "dashboard:../x")


def test_replacing_a_capture_is_allowed_at_the_image_limit(store, monkeypatch):
    files = FakeFiles()
    monkeypatch.setattr(sc.databricks_service, "get_workspace_client", lambda: type("W", (), {"files": files})())
    sc.add_image(PNG, "pipeline", "", "pipeline")
    for n in range(sc.MAX_IMAGES - 1):
        sc.add_image(PNG, "page", f"shot {n}")
    sc.add_image(PNG, "pipeline", "", "pipeline")  # a replacement, not a 13th image
    with pytest.raises(ValueError, match="Up to"):
        sc.add_image(PNG, "dashboard", "", "dashboard:sales")
