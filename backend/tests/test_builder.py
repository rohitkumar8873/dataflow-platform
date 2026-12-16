"""AI Pipeline Builder routes: plan stores nothing, land converts Excel, names already in use are refused."""
import io
import json

import pandas as pd
from fastapi.testclient import TestClient

from app.main import app
from app.routers import builder
from app.services import ai_plan_service, bronze_service, upload_service

client = TestClient(app)
CSV = b"Order ID,City,Qty\n1,Pune,2\n2,Delhi,5\n"


def never_called(*args, **kwargs):
    raise AssertionError("This must not be called.")


def test_plan_previews_and_plans_without_storing(monkeypatch):
    seen = {}

    def fake_plan(name, preview, instruction):
        seen.update(name=name, columns=[c["name"] for c in preview["columns"]], instruction=instruction)
        return {"gold_name": "x"}
    monkeypatch.setattr(builder, "source_in_use", lambda name: False)
    monkeypatch.setattr(ai_plan_service, "make_plan", fake_plan)
    monkeypatch.setattr(upload_service, "save_upload", never_called)
    monkeypatch.setattr(bronze_service, "register_source", never_called)

    response = client.post("/api/builder/plan", files={"file": ("sales.csv", CSV, "text/csv")},
                           data={"source_name": "Sales", "instruction": "qty by city"})
    assert response.status_code == 200, response.text
    assert response.json()["plan"] == {"gold_name": "x"}
    assert seen == {"name": "sales", "columns": ["Order ID", "City", "Qty"], "instruction": "qty by city"}


def test_name_in_use_is_refused_before_the_ai_is_asked(monkeypatch):
    monkeypatch.setattr(builder, "source_in_use", lambda name: True)
    monkeypatch.setattr(ai_plan_service, "make_plan", never_called)
    response = client.post("/api/builder/plan", files={"file": ("sales.csv", CSV, "text/csv")},
                           data={"source_name": "sales"})
    assert response.status_code == 400 and "already exists" in response.json()["detail"]


def test_bad_source_name_is_422():
    response = client.post("/api/builder/plan", files={"file": ("sales.csv", CSV, "text/csv")},
                           data={"source_name": "my sales!"})
    assert response.status_code == 422


def test_land_stores_excel_as_csv_and_registers(monkeypatch):
    stored = {}

    def fake_save(raw, filename, name):
        stored.update(raw=raw, filename=filename, name=name)
        return {"stored_path": f"/x/{filename}"}
    monkeypatch.setattr(builder, "source_in_use", lambda name: False)
    monkeypatch.setattr(upload_service, "save_upload", fake_save)
    monkeypatch.setattr(bronze_service, "register_source", lambda name: {"source_name": name, "file_format": "csv"})

    buffer = io.BytesIO()
    pd.DataFrame({"City": ["Pune"], "Qty": [2]}).to_excel(buffer, index=False)
    response = client.post("/api/builder/land", data={"source_name": "Sales"},
                           files={"file": ("sales.xlsx", buffer.getvalue(), "application/octet-stream")})
    assert response.status_code == 201, response.text
    assert stored["filename"] == "sales.csv" and stored["name"] == "sales"
    assert stored["raw"].decode().splitlines()[0] == "City,Qty"
    assert response.json()["source"] == {"source_name": "sales", "file_format": "csv"}


def test_land_stores_json_lines_file_as_json_array(monkeypatch):
    stored = {}

    def fake_save(raw, filename, name):
        stored.update(raw=raw, filename=filename)
        return {"stored_path": f"/x/{filename}"}
    monkeypatch.setattr(builder, "source_in_use", lambda name: False)
    monkeypatch.setattr(upload_service, "save_upload", fake_save)
    monkeypatch.setattr(bronze_service, "register_source", lambda name: {"source_name": name, "file_format": "json"})

    lines = b'{"City": "Pune", "Qty": 2}\n{"City": "Delhi", "Qty": 5}\n'
    response = client.post("/api/builder/land", data={"source_name": "orders"},
                           files={"file": ("orders.jsonl", lines, "application/x-ndjson")})
    assert response.status_code == 201, response.text
    assert stored["filename"] == "orders.json"
    assert json.loads(stored["raw"]) == [{"City": "Pune", "Qty": 2}, {"City": "Delhi", "Qty": 5}]


def test_unreadable_excel_is_a_clear_400(monkeypatch):
    monkeypatch.setattr(builder, "source_in_use", lambda name: False)
    monkeypatch.setattr(upload_service, "save_upload", never_called)
    response = client.post("/api/builder/land", data={"source_name": "sales"},
                           files={"file": ("sales.xlsx", b"not a real workbook", "application/octet-stream")})
    assert response.status_code == 400 and "Could not read the file as XLSX" in response.json()["detail"]
