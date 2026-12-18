"""AI Pipeline Builder plan: cleaned names, validation with the real schemas, trims, chart fallback, retry."""
import io
import json

import pandas as pd
import pytest

from app.services import ai_config_service as ai
from app.services import ai_plan_service as plan_service

PREVIEW = {
    "columns": [{"name": "Order ID", "type": "int64"}, {"name": "City", "type": "object"},
                {"name": "Unit Price ($)", "type": "float64"}, {"name": "Qty", "type": "int64"}],
    "rows": [{"Order ID": 1, "City": " Pune ", "Unit Price ($)": 9.5, "Qty": 2}],
}

GOOD = {
    "config": {
        "silver": {"primary_keys": ["order_id"],
                   "columns": [{"name": "city", "trim": True, "case": "upper"},
                               {"name": "unit_price", "cast": "double", "rename_to": "price"},
                               {"name": "ghost", "trim": True}],
                   "derived_columns": [{"name": "amount", "expression": "price * qty"}],
                   "custom_sql": "SELECT * FROM source"},
        "gold_name": "Revenue By City",
        "gold": {"base": "wrong", "group_by": ["city", "_ingested_at"], "custom_sql": "DROP TABLE x",
                 "measures": [{"name": "revenue", "func": "sum", "column": "amount"},
                              {"name": "ghosts", "func": "sum", "column": "ghost"}]},
        "charts": [{"title": "Revenue by city", "type": "bar", "table": "x", "dimension": "city", "metric": "revenue"},
                   {"title": "Bad", "type": "bar", "table": "x", "dimension": "qty", "metric": "revenue"},
                   {"title": "Total", "type": "kpi", "table": "x", "metric": "revenue"}],
    },
    "explanation": "Clean, then revenue per city.",
}


@pytest.fixture
def fake_chat(monkeypatch):
    replies, calls = [], []

    def chat(system, user):
        calls.append((system, user))
        return replies.pop(0)
    monkeypatch.setattr(ai, "_chat", chat)
    return replies, calls


def test_columns_are_cleaned_like_the_bronze_pipeline():
    names = [c["name"] for c in plan_service.bronze_columns(PREVIEW)]
    assert names == ["order_id", "city", "unit_price", "qty", "_source_file", "_file_modified_at", "_ingested_at"]


def test_plan_is_validated_and_trimmed(fake_chat):
    replies, calls = fake_chat
    replies.append(json.dumps(GOOD))
    plan = plan_service.make_plan("orders", PREVIEW, "revenue by city")
    assert [c["name"] for c in plan["silver"]["columns"]] == ["city", "unit_price"]  # ghost dropped
    assert plan["silver"]["custom_sql"] is None and plan["gold"]["custom_sql"] is None  # never from the AI
    assert plan["gold"]["base"] == "orders" and plan["gold"]["join"] is None
    assert plan["gold"]["group_by"] == ["city"]  # audit column dropped
    assert [m["name"] for m in plan["gold"]["measures"]] == ["revenue"]  # derived column is usable
    assert plan["gold_name"] == "orders_revenue_by_city"  # prefixed: never overwrites
    assert [c["title"] for c in plan["charts"]] == ["Revenue by city", "Total"]  # qty isn't a group-by column
    assert all(c["table"] == "orders_revenue_by_city" for c in plan["charts"])
    assert plan["explanation"] == "Clean, then revenue per city."
    assert "revenue by city" in calls[0][0] and "unit_price (float64)" in calls[0][1]  # goal and cleaned names
    assert "_ingested_at" not in calls[0][1]


def test_missing_charts_get_a_fallback(fake_chat):
    replies, _ = fake_chat
    answer = json.loads(json.dumps(GOOD))
    answer["config"]["charts"] = []
    replies.append(json.dumps(answer))
    charts = plan_service.make_plan("orders", PREVIEW)["charts"]
    assert len(charts) == 1 and charts[0]["dimension"] == "city" and charts[0]["metric"] == "revenue"


def test_plan_without_usable_measures_is_retried_with_the_reason_then_counts_rows(fake_chat):
    replies, calls = fake_chat
    bad = {"config": {"silver": {"primary_keys": ["order_id"]}, "gold_name": "x",
                      "gold": {"measures": [{"name": "n", "func": "sum", "column": "nope"}]}}}
    replies.extend([json.dumps(bad), json.dumps(bad)])
    plan = plan_service.make_plan("orders", PREVIEW)
    assert len(calls) == 2 and "measure columns: nope" in calls[1][1] and "unit_price" in calls[1][1]
    assert plan["gold"]["measures"] == [{"name": "row_count", "func": "count", "column": "order_id"}]
    assert plan["charts"][0]["metric"] == "row_count"


def test_plan_that_is_never_json_fails(fake_chat):
    replies, calls = fake_chat
    replies.extend(["not json", "still not json"])
    with pytest.raises(ValueError, match="plan wasn't valid"):
        plan_service.make_plan("orders", PREVIEW)
    assert len(calls) == 2 and "previous answer was invalid" in calls[1][1]


def test_excel_becomes_csv():
    buffer = io.BytesIO()
    pd.DataFrame({"City": ["Pune"], "Qty": [2]}).to_excel(buffer, index=False)
    raw, name, ext = plan_service.to_landing_file(buffer.getvalue(), "sales.xlsx", "xlsx")
    assert (name, ext) == ("sales.csv", "csv") and raw.decode().splitlines() == ["City,Qty", "Pune,2"]


def test_json_lines_become_one_array_and_csv_is_unchanged():
    raw, _, _ = plan_service.to_landing_file(b'{"a": 1}\n{"a": 2}\n', "x.json", "json")
    assert json.loads(raw) == [{"a": 1}, {"a": 2}]
    assert plan_service.to_landing_file(b"a\n1\n", "x.csv", "csv") == (b"a\n1\n", "x.csv", "csv")


# ---------- Phase 41: several sources in one plan ----------
ORDERS = {"columns": [{"name": "order_id", "type": "object"}, {"name": "customer_id", "type": "object"},
                      {"name": "amount", "type": "float64"}],
          "rows": [{"order_id": "O1", "customer_id": "C1", "amount": 10.0}]}
CUSTOMERS = {"columns": [{"name": "customer_id", "type": "object"}, {"name": "City", "type": "object"}],
             "rows": [{"customer_id": "C1", "City": "Pune"}]}
MULTI = {
    "config": {
        "silver": {"orders": {"primary_keys": ["order_id"], "columns": [{"name": "amount", "cast": "double"}]},
                   "customers": {"columns": [{"name": "city", "trim": True, "case": "upper"}], "custom_sql": "x"}},
        "gold_name": "revenue_by_city",
        "gold": {"base": "orders", "base_catalog": "other", "custom_sql": "DROP TABLE x",
                 "joins": [{"source": "customers", "left_key": "customer_id", "right_key": "customer_id",
                            "catalog": "elsewhere"}],
                 "group_by": ["city"], "measures": [{"name": "revenue", "func": "sum", "column": "amount"}]},
        "charts": [{"title": "Revenue by city", "type": "bar", "table": "x", "dimension": "city", "metric": "revenue"}],
    },
    "explanation": "Join orders to customers.",
}


@pytest.fixture
def fake_multi_chat(monkeypatch):
    replies, calls = [], []

    def chat(system, user, **options):
        calls.append((system, user, options))
        return replies.pop(0)
    monkeypatch.setattr(ai, "_chat", chat)
    return replies, calls


def test_multi_plan_has_silver_per_source_and_a_checked_join(fake_multi_chat):
    replies, calls = fake_multi_chat
    replies.append(json.dumps(MULTI))
    plan = plan_service.make_multi_plan({"orders": ORDERS, "customers": CUSTOMERS}, "revenue by city")
    assert plan["source_name"] == "orders" and plan["silver"]["primary_keys"] == ["order_id"]
    assert [s["source_name"] for s in plan["extra_sources"]] == ["customers"]
    assert plan["extra_sources"][0]["silver"]["columns"][0]["case"] == "upper"
    assert plan["extra_sources"][0]["silver"]["custom_sql"] is None
    gold = plan["gold"]
    assert gold["base_catalog"] is None and gold["custom_sql"] is None
    assert gold["joins"][0]["source"] == "customers" and gold["joins"][0]["catalog"] is None
    assert gold["group_by"] == ["city"]  # a column of the joined source is usable
    assert plan["gold_name"] == "orders_revenue_by_city"
    assert calls[0][2] == {"max_tokens": plan_service.MULTI_MAX_TOKENS}
    assert "Source: customers" in calls[0][1] and "orders, customers" in calls[0][0]


def test_multi_plan_with_a_bad_join_is_retried(fake_multi_chat):
    replies, calls = fake_multi_chat
    bad = json.loads(json.dumps(MULTI))
    bad["config"]["gold"]["joins"][0]["right_key"] = "nope"
    replies.extend([json.dumps(bad), json.dumps(MULTI)])
    plan = plan_service.make_multi_plan({"orders": ORDERS, "customers": CUSTOMERS})
    assert len(calls) == 2 and "right_key is not a Silver column of customers" in calls[1][1]
    assert plan["gold"]["joins"][0]["right_key"] == "customer_id"


def test_multi_plan_base_must_be_a_new_source(fake_multi_chat):
    replies, _ = fake_multi_chat
    bad = json.loads(json.dumps(MULTI))
    bad["config"]["gold"]["base"] = "sales"
    replies.extend([json.dumps(bad), json.dumps(bad)])
    with pytest.raises(ValueError, match="gold.base must be one of"):
        plan_service.make_multi_plan({"orders": ORDERS, "customers": CUSTOMERS})


def test_one_source_uses_the_single_file_plan(fake_chat):
    replies, _ = fake_chat
    replies.append(json.dumps(GOOD))
    plan = plan_service.make_multi_plan({"orders": PREVIEW})
    assert plan["extra_sources"] == [] and plan["gold_name"] == "orders_revenue_by_city"


def test_multi_plan_measuring_a_source_that_is_not_joined_is_retried(fake_multi_chat):
    replies, calls = fake_multi_chat
    bad = json.loads(json.dumps(MULTI))
    bad["config"]["gold"].update(base="customers", joins=[], group_by=["city"])  # amount is in orders, not joined
    replies.extend([json.dumps(bad), json.dumps(MULTI)])
    plan = plan_service.make_multi_plan({"orders": ORDERS, "customers": CUSTOMERS})
    assert "measure columns: amount" in calls[1][1] and "city, customer_id" in calls[1][1]
    assert plan["source_name"] == "orders" and plan["gold"]["measures"][0]["column"] == "amount"


def test_multi_plan_falls_back_to_a_row_count_on_the_retry(fake_multi_chat):
    replies, _ = fake_multi_chat
    bad = json.loads(json.dumps(MULTI))
    bad["config"]["gold"].update(base="customers", joins=[], group_by=["city"])
    replies.extend([json.dumps(bad), json.dumps(bad)])
    plan = plan_service.make_multi_plan({"orders": ORDERS, "customers": CUSTOMERS})
    assert plan["source_name"] == "customers"
    assert plan["gold"]["measures"] == [{"name": "row_count", "func": "count", "column": "customer_id"}]
    assert plan["gold"]["group_by"] == ["city"] and plan["charts"][0]["dimension"] == "city"
