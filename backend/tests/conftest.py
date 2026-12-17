"""Shared test fixtures. Nothing here talks to Databricks."""
import pytest

from app.services import dashboard_service, gold_service

# Column types as Unity Catalog reports them (fakes for tests)
SILVER = {
    "orders": {"order_id": "int", "customer_id": "int", "category": "string", "quantity": "int",
               "total_amount": "decimal(29,2)", "status": "string"},
    "customers": {"customer_id": "int", "name": "string", "city": "string"},
    "crm.customers": {"customer_id": "int", "segment": "string"},  # Silver table in another catalog, crm
    "erp.regions": {"city": "string", "region": "string"},  # a third catalog, for chained joins
}
GOLD = {
    "sales_by_city": {"city": "string", "category": "string", "order_count": "bigint",
                      "revenue": "decimal(38,2)"},
}


def _lookup(tables: dict, kind: str):
    def columns(name: str, catalog: str | None = None) -> dict[str, str]:
        name = f"{catalog}.{name}" if catalog else name
        if name not in tables:
            raise ValueError(f"{kind} table '{name}' doesn't exist yet.")
        return tables[name]
    return columns


@pytest.fixture
def fake_silver(monkeypatch):
    """Silver column lookups return the fake tables above instead of calling Unity Catalog."""
    monkeypatch.setattr(gold_service, "silver_columns", _lookup(SILVER, "Silver"))


@pytest.fixture
def fake_gold(monkeypatch):
    """Gold column lookups return the fake tables above instead of calling Unity Catalog."""
    monkeypatch.setattr(dashboard_service, "gold_columns", _lookup(GOLD, "Gold"))