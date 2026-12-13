"""The AI SQL guard is the main safety barrier for AI-generated SQL, so it gets the most tests."""
import pytest

from app.core.ai_sql_guard import UnsafeSQL, check_sql

CATALOG = "dataflow"
SCHEMAS = {"silver", "gold"}
MAX_ROWS = 200


def check(sql: str) -> str:
    return check_sql(sql, CATALOG, SCHEMAS, MAX_ROWS)


# ---------- queries that must be allowed ----------

def test_simple_select_gets_the_row_limit():
    assert check("SELECT city FROM dataflow.gold.sales_by_city").endswith("LIMIT 200")


def test_smaller_limit_is_kept():
    assert check("SELECT city FROM dataflow.gold.sales_by_city LIMIT 3").endswith("LIMIT 3")


def test_larger_limit_is_capped():
    assert check("SELECT city FROM dataflow.gold.sales_by_city LIMIT 100000").endswith("LIMIT 200")


def test_schema_dot_table_gets_the_catalog_added():
    assert "dataflow.silver.orders" in check("SELECT * FROM silver.orders")


def test_cte_and_join_are_allowed():
    sql = """
        WITH c AS (SELECT customer_id, city FROM dataflow.silver.customers)
        SELECT c.city, SUM(o.total_amount) AS revenue
        FROM dataflow.silver.orders o JOIN c ON o.customer_id = c.customer_id
        GROUP BY c.city
    """
    assert "LIMIT 200" in check(sql)


def test_trailing_semicolon_is_tolerated():
    assert check("SELECT 1 AS x FROM dataflow.gold.sales_by_city;").endswith("LIMIT 200")


# ---------- queries that must be refused ----------

@pytest.mark.parametrize(
    "sql",
    [
        "",
        "   ",
        "DROP TABLE dataflow.silver.orders",
        "DELETE FROM dataflow.silver.orders",
        "INSERT INTO dataflow.silver.orders VALUES (1)",
        "UPDATE dataflow.silver.orders SET quantity = 0",
        "MERGE INTO dataflow.silver.orders t USING dataflow.silver.orders s ON t.order_id = s.order_id "
        "WHEN MATCHED THEN DELETE",
        "CREATE TABLE dataflow.gold.x AS SELECT 1",
        "TRUNCATE TABLE dataflow.silver.orders",
        "SELECT 1; DROP TABLE dataflow.silver.orders",
        "SELECT * FROM dataflow.silver.orders -- hidden comment",
        "SELECT * FROM dataflow.silver.orders /* hidden */",
        "SELECT * FROM dataflow.metadata.bronze_sources",  # metadata is off-limits
        "SELECT * FROM dataflow.bronze.orders",  # only Silver and Gold
        "SELECT * FROM other_catalog.silver.orders",
        "SELECT * FROM orders",  # unqualified table that is not a CTE
        "SELECT * FROM read_files('/Volumes/dataflow/landing/x.csv')",
        "SELECT secret('scope', 'key') FROM dataflow.gold.sales_by_city",
        "SELECT http_request('https://example.com') FROM dataflow.gold.sales_by_city",
        "SHOW TABLES",
        "SET spark.sql.ansi.enabled = false",
    ],
)
def test_unsafe_sql_is_refused(sql):
    with pytest.raises(UnsafeSQL):
        check(sql)


def test_refusal_message_names_the_allowed_schemas():
    with pytest.raises(UnsafeSQL, match="dataflow.gold, dataflow.silver"):
        check("SELECT * FROM dataflow.metadata.dashboards")