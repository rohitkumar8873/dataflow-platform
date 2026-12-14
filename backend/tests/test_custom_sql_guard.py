"""Custom SQL steps (Silver and Gold) use the same guard as the AI, without the LIMIT."""
import pytest

from app.core.ai_sql_guard import UnsafeSQL, check_custom_sql, check_sql

CAT = "dataflow"


def silver(sql):
    return check_custom_sql(sql, CAT, set(), {"source"})


def gold(sql):
    return check_custom_sql(sql, CAT, {"silver"})


def test_silver_sql_on_source_is_allowed_without_limit():
    out = silver("SELECT *, price * stock AS stock_value FROM source WHERE category <> 'Test'")
    assert "source" in out.lower()
    assert "limit" not in out.lower()


def test_silver_sql_cannot_read_other_tables():
    with pytest.raises(UnsafeSQL, match="Read only from: source"):
        silver("SELECT * FROM dataflow.silver.orders")


def test_gold_sql_is_qualified_and_has_no_limit():
    out = gold("SELECT category, sum(stock) AS total_stock FROM silver.products GROUP BY category")
    assert "dataflow.silver.products" in out.lower()
    assert "limit" not in out.lower()


def test_gold_sql_cannot_read_bronze_or_gold():
    with pytest.raises(UnsafeSQL, match="not allowed"):
        gold("SELECT * FROM dataflow.bronze.products")


@pytest.mark.parametrize("bad", [
    "DROP TABLE dataflow.silver.products",
    "SELECT 1; SELECT 2",
    "DELETE FROM source",
    "SELECT * FROM source -- hi",
    "SELECT * FROM read_files('/Volumes/x')",
])
def test_unsafe_sql_is_refused(bad):
    with pytest.raises(UnsafeSQL):
        silver(bad)


def test_ai_check_still_adds_limit():
    assert "limit 50" in check_sql("SELECT * FROM silver.products", CAT, {"silver"}, 50).lower()
