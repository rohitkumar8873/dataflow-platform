"""Custom SQL steps: Silver runs it last on the final rows, Gold uses it instead of the form."""
import pytest
from pydantic import ValidationError

from app.core.ai_sql_guard import rename_local_table, spark_template
from app.schemas.gold import GoldConfigRequest
from app.schemas.silver import SilverConfigRequest
from app.services import gold_service, silver_service

BRONZE = [
    {"name": "product_id", "type": "string"},
    {"name": "price", "type": "string"},
    {"name": "_ingested_at", "type": "timestamp"},
]


@pytest.fixture
def fake_bronze(monkeypatch):
    monkeypatch.setattr(silver_service, "bronze_columns", lambda source: BRONZE)


def test_rename_keeps_source_alias():
    out = rename_local_table("SELECT source.price FROM source", "source", "final").lower()
    assert "final" in out and "as source" in out


def test_spark_template_escapes_braces():
    out = spark_template("SELECT * FROM source WHERE price <> '{x}'")
    assert "{source}" in out and "'{{x}}'" in out


def test_silver_custom_sql_becomes_last_cte(fake_bronze):
    cfg = SilverConfigRequest(custom_sql="SELECT *, price * 2 AS double_price FROM source")
    compiled = silver_service.compile_config("products", cfg)
    assert "{source}" in compiled["custom_sql_template"]
    sql = silver_service.build_sql("products", compiled)
    assert "custom AS (" in sql and "as source" in sql.lower()


def test_silver_blank_custom_sql_is_ignored(fake_bronze):
    compiled = silver_service.compile_config("products", SilverConfigRequest(custom_sql="   "))
    assert compiled["custom_sql"] is None
    assert "custom AS" not in silver_service.build_sql("products", compiled)


def test_silver_custom_sql_cannot_read_other_tables(fake_bronze):
    with pytest.raises(ValueError):
        silver_service.compile_config("products", SilverConfigRequest(custom_sql="SELECT * FROM dataflow.silver.orders"))


def test_gold_custom_sql_needs_no_measures():
    cfg = GoldConfigRequest(base="products", custom_sql="SELECT category, sum(stock) AS s FROM silver.products GROUP BY category")
    assert ".silver.products" in gold_service.compile_config(cfg)["sql"].lower()


def test_gold_needs_measures_or_sql():
    with pytest.raises(ValidationError, match="at least one measure"):
        GoldConfigRequest(base="products")
