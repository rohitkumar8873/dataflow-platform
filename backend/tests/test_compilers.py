"""The backend turns metadata (rules, configs, chart specs) into SQL. These tests pin that SQL down."""
import pytest
from pydantic import ValidationError

from app.schemas.dashboard import ChartSpec
from app.schemas.gold import GoldConfigRequest
from app.services.dashboard_service import chart_sql
from app.services.databricks_service import quote_identifier as q
from app.services.gold_service import compile_config


# ---------- Gold: config -> one SELECT ----------

def gold(**overrides) -> GoldConfigRequest:
    config = {
        "base": "orders",
        "group_by": ["category"],
        "measures": [{"name": "revenue", "func": "sum", "column": "total_amount"}],
    }
    return GoldConfigRequest(**{**config, **overrides})


def test_gold_group_by_and_sum(fake_silver):
    sql = compile_config(gold())["sql"]
    assert f"sum(b.{q('total_amount')}) AS {q('revenue')}" in sql
    assert sql.endswith(f"GROUP BY b.{q('category')}")


def test_gold_join_takes_columns_from_the_joined_table(fake_silver):
    config = gold(
        join={"source": "customers", "left_key": "customer_id", "right_key": "customer_id", "how": "left"},
        group_by=["city"],
    )
    sql = compile_config(config)["sql"]
    assert " LEFT JOIN " in sql
    assert f"b.{q('customer_id')} = j1.{q('customer_id')}" in sql
    assert f"GROUP BY j1.{q('city')}" in sql


def test_gold_unknown_column_is_refused(fake_silver):
    with pytest.raises(ValueError, match="not in Silver"):
        compile_config(gold(group_by=["region"]))


def test_gold_sum_of_text_is_refused(fake_silver):
    with pytest.raises(ValueError, match="needs a number"):
        compile_config(gold(measures=[{"name": "x", "func": "sum", "column": "status"}]))


def test_gold_count_of_text_is_allowed(fake_silver):
    sql = compile_config(gold(measures=[{"name": "orders", "func": "count", "column": "status"}]))["sql"]
    assert f"count(b.{q('status')})" in sql


def test_gold_bad_join_key_is_refused(fake_silver):
    config = gold(join={"source": "customers", "left_key": "nope", "right_key": "customer_id", "how": "inner"})
    with pytest.raises(ValueError, match="Join key"):
        compile_config(config)


# ---------- Dashboard: chart spec -> one SELECT ----------

def chart(**overrides) -> ChartSpec:
    spec = {"title": "Revenue by city", "type": "bar", "table": "sales_by_city",
            "dimension": "city", "metric": "revenue", "agg": "sum", "sort": "value_desc", "limit": 5}
    return ChartSpec(**{**spec, **overrides})


def test_bar_chart_sql_has_label_value_order_and_limit(fake_gold):
    sql = chart_sql(chart())
    assert sql.startswith(f"SELECT {q('city')} AS label, sum({q('revenue')}) AS value FROM ")
    assert sql.endswith("ORDER BY value DESC LIMIT 5")


def test_kpi_is_one_number_without_group_by(fake_gold):
    sql = chart_sql(chart(type="kpi"))
    assert "GROUP BY" not in sql and "AS label" not in sql


def test_chart_sum_of_text_is_refused(fake_gold):
    with pytest.raises(ValueError, match="needs a number"):
        chart_sql(chart(dimension="category", metric="city"))


def test_chart_unknown_column_is_refused(fake_gold):
    with pytest.raises(ValueError, match="not in Gold table"):
        chart_sql(chart(metric="profit"))


@pytest.mark.parametrize(
    "overrides",
    [
        {"type": "bar", "dimension": None},  # a bar chart needs a dimension
        {"dimension": "revenue"},  # dimension == metric
        {"limit": 101},  # above the maximum
        {"table": "sales; DROP TABLE x"},  # not a valid name
        {"metric": "revenue`) --"},  # not a valid name
    ],
)
def test_invalid_chart_specs_are_rejected_before_any_sql(overrides):
    with pytest.raises(ValidationError):
        chart(**overrides)


# ---------- Identifiers ----------

@pytest.mark.parametrize("name", ["orders; DROP TABLE x", "a`b", "", "1abc", "my table"])
def test_unsafe_identifiers_are_refused(name):
    with pytest.raises(ValueError):
        q(name)