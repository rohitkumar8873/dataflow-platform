"""AI suggestions: JSON extraction, validation with the real schemas, one retry, safety trims."""
import json

import pytest

from app.main import app
from app.services import ai_config_service as ai

COLUMNS = ["company_id", "company_name", "industry", "employees", "_ingested_at"]
ROWS = [{"company_id": "1001", "company_name": " Acme ", "industry": "IT", "employees": "120", "_ingested_at": "x"}]


@pytest.fixture
def fake(monkeypatch):
    replies = []
    calls = []
    monkeypatch.setattr(ai, "bronze_sample", lambda source: ("`c`.`bronze`.`company_data`", COLUMNS, ROWS))
    monkeypatch.setattr(ai, "silver_sample", lambda source: ("`c`.`silver`.`company_data`", COLUMNS, ROWS))

    def chat(system, user):
        calls.append(user)
        return replies.pop(0)
    monkeypatch.setattr(ai, "_chat", chat)
    monkeypatch.setattr(ai, "compiled_sql_silver", lambda source, config: "SELECT 1 AS silver")
    monkeypatch.setattr(ai, "compiled_sql_gold", lambda config: "SELECT 1 AS gold")
    return replies, calls


SILVER_OK = {"config": {"primary_keys": ["company_id", "ghost"],
                        "columns": [{"name": "company_name", "trim": True}, {"name": "ghost", "trim": True}],
                        "custom_sql": "SELECT * FROM source"},
             "explanation": "Trim names."}


def test_extract_json_from_fenced_reply():
    assert ai.extract_json('Sure!\n```json\n{"a": 1}\n```') == {"a": 1}


def test_silver_suggestion_is_validated_and_trimmed(fake):
    replies, calls = fake
    replies.append(json.dumps(SILVER_OK))
    result = ai.suggest_silver("company_data")
    assert [c["name"] for c in result["config"]["columns"]] == ["company_name"]  # unknown column dropped
    assert result["config"]["primary_keys"] == ["company_id"]
    assert result["config"]["custom_sql"] is None  # never from the AI
    assert result["explanation"] == "Trim names." and len(calls) == 1


def test_invalid_reply_is_retried_once(fake):
    replies, calls = fake
    replies.extend(["not json at all", json.dumps(SILVER_OK)])
    assert ai.suggest_silver("company_data")["config"]["primary_keys"] == ["company_id"]
    assert len(calls) == 2 and "previous answer was invalid" in calls[1]


def test_invalid_twice_gives_a_clear_error(fake):
    replies, _ = fake
    replies.extend(["nope", '{"config": {"expectations": [{"name": "valid_id"}]}}'])  # condition is required
    with pytest.raises(ValueError, match="suggestion wasn't valid"):
        ai.suggest_silver("company_data")


def test_gold_base_is_forced_and_no_join(fake):
    replies, _ = fake
    replies.append(json.dumps({"config": {
        "base": "something_else", "join": {"source": "x", "left_key": "a", "right_key": "b"},
        "group_by": ["industry", "ghost"],
        "measures": [{"name": "total_employees", "func": "sum", "column": "employees"},
                     {"name": "bad", "func": "sum", "column": "ghost"}]}}))
    config = ai.suggest_gold("company_data")["config"]
    assert config["base"] == "company_data" and config["join"] is None
    assert config["group_by"] == ["industry"] and [m["name"] for m in config["measures"]] == ["total_employees"]


def test_routes_exist():
    paths = app.openapi()["paths"]
    assert "post" in paths["/api/ai/suggest/silver"] and "post" in paths["/api/ai/suggest/gold"]


def test_suggestion_includes_the_compiled_sql(fake):
    replies, _ = fake
    replies.append(json.dumps(SILVER_OK))
    assert ai.suggest_silver("company_data")["sql"] == "SELECT 1 AS silver"
