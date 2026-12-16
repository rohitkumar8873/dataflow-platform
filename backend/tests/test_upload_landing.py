"""File Upload page: Excel is stored as CSV so Bronze (Auto Loader) can read it."""
import io

import pandas as pd
from fastapi.testclient import TestClient

from app.main import app
from app.services import upload_service

client = TestClient(app)


def test_excel_upload_is_stored_as_csv(monkeypatch):
    stored = {}

    def fake_save(raw, filename, name):
        stored.update(raw=raw, filename=filename, name=name)
        return {"stored_path": f"/x/{filename}"}
    monkeypatch.setattr(upload_service, "save_upload", fake_save)

    buffer = io.BytesIO()
    pd.DataFrame({"Store ID": ["ST01"], "Stock Qty": [40]}).to_excel(buffer, index=False)
    response = client.post("/api/uploads", data={"source_name": "inventory"},
                           files={"file": ("inventory.xlsx", buffer.getvalue(), "application/octet-stream")})
    assert response.status_code == 201, response.text
    assert stored["filename"] == "inventory.csv" and stored["name"] == "inventory"
    assert stored["raw"].decode().splitlines() == ["Store ID,Stock Qty", "ST01,40"]


def test_csv_upload_is_stored_unchanged(monkeypatch):
    stored = {}
    monkeypatch.setattr(upload_service, "save_upload",
                        lambda raw, filename, name: stored.update(raw=raw, filename=filename) or {"ok": True})
    csv = b"a,b\n1,2\n"
    response = client.post("/api/uploads", data={"source_name": "plain"},
                           files={"file": ("plain.csv", csv, "text/csv")})
    assert response.status_code == 201, response.text
    assert stored == {"raw": csv, "filename": "plain.csv"}


def test_broken_excel_upload_is_a_clear_400(monkeypatch):
    monkeypatch.setattr(upload_service, "save_upload", lambda *a: {"ok": True})
    response = client.post("/api/uploads", data={"source_name": "bad"},
                           files={"file": ("bad.xlsx", b"not a workbook", "application/octet-stream")})
    assert response.status_code == 400 and "Could not read the file as XLSX" in response.json()["detail"]
