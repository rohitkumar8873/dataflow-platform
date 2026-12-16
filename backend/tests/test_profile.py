"""Data profiling: stats and suggested Silver rules from a file, with no Databricks calls."""
import json

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.schemas.silver import SilverConfigRequest
from app.services import profile_service as ps

ORDERS = [
    {"Order ID": "A1", "Order Date": "2026-01-02", "City": " Mumbai", "Quantity": 2, "Payment": "Card"},
    {"Order ID": "A2", "Order Date": "03/01/2026", "City": "mumbai", "Quantity": "3", "Payment": None},
    {"Order ID": "A3", "Order Date": "2026-01-04", "City": "Pune", "Quantity": 1, "Payment": "Cash"},
    {"Order ID": "A4", "Order Date": "2026-01-05", "City": "Pune", "Quantity": 5, "Payment": "Cash"},
    {"Order ID": "A4", "Order Date": "2026-01-05", "City": "Pune", "Quantity": 5, "Payment": "Cash"},  # exact copy
]


def _by_name(profile):
    return {c["bronze_name"]: c for c in profile["columns"]}


def test_json_profile_finds_the_planted_problems():
    profile = ps.profile_bytes(json.dumps(ORDERS).encode(), "orders.json")
    cols = _by_name(profile)
    assert profile["rows"] == 5 and profile["duplicate_rows"] == 1
    assert profile["key_column"] == "order_id"  # unique once the exact copy is ignored
    assert cols["order_date"]["rule"] == {"cast": "date", "date_formats": ["yyyy-MM-dd", "dd/MM/yyyy"]}
    assert cols["city"]["rule"] == {"trim": True, "case": "lower"}
    assert cols["quantity"]["kind"] == "number" and cols["quantity"]["rule"] == {"cast": "bigint"}
    assert cols["payment"]["rule"] == {"fill_null": "Unknown"} and cols["payment"]["nulls"] == 1


def test_suggestion_passes_the_silver_model_and_explains_itself():
    profile = ps.profile_bytes(json.dumps(ORDERS).encode(), "orders.json")
    config = SilverConfigRequest(**profile["silver_config"])
    assert config.primary_keys == ["order_id"]
    assert {c.name for c in config.columns} == {"order_date", "city", "quantity", "payment"}
    assert config.expectations[0].condition == "order_id IS NOT NULL"
    assert any(r.startswith("city:") for r in profile["reasons"])


def test_csv_numbers_that_bronze_infers_need_no_cast_but_codes_and_bad_values_do():
    csv = "id,zip,price,qty\n1,0123,10.5,4\n2,0456,11,-2\n3,0789,12,3\n4,0001,N/A,1\n5,0002,13,2\n6,0003,14,2\n" \
          "7,0004,15,2\n8,0005,16,2\n9,0006,17,2\n10,0007,18,2\n11,0008,19,2\n"
    cols = _by_name(ps.profile_bytes(csv.encode(), "t.csv"))
    assert cols["id"]["rule"] == {}  # Bronze infers numbers by itself
    assert cols["zip"]["kind"] == "text"  # leading zeros: not a number
    assert cols["price"]["rule"] == {"cast": "double"} and "not numbers" in cols["price"]["issues"][0]
    assert cols["qty"]["checks"][0]["condition"] == "qty IS NULL OR qty >= 0"
    assert cols["qty"]["histogram"] and sum(b["count"] for b in cols["qty"]["histogram"]) == 11


def test_profile_rejects_unreadable_and_unsupported_files():
    with pytest.raises(ValueError, match="not allowed"):
        ps.profile_bytes(b"x", "notes.txt")
    with pytest.raises(ValueError, match="Could not read"):
        ps.profile_bytes(b"{not json", "bad.json")


def test_profile_endpoint_returns_json_for_an_upload():
    client = TestClient(app)
    res = client.post("/api/uploads/profile", files={"file": ("orders.json", json.dumps(ORDERS), "application/json")})
    assert res.status_code == 200
    assert res.json()["key_column"] == "order_id"


def test_source_profile_reads_the_latest_landed_file(monkeypatch):
    monkeypatch.setattr(ps.databricks_service, "query_rows",
                        lambda sql, params=None: [{"stored_path": "/Volumes/c/landing/raw/orders/1_orders.json",
                                                   "original_filename": "orders.json"}])

    class Files:
        def download(self, path):
            assert path.endswith("1_orders.json")
            return type("R", (), {"contents": __import__("io").BytesIO(json.dumps(ORDERS).encode())})()

    monkeypatch.setattr(ps.databricks_service, "get_workspace_client", lambda: type("W", (), {"files": Files()})())
    profile = ps.profile_source("Orders")
    assert profile["source_name"] == "orders" and profile["rows"] == 5
