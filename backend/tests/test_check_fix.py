"""AI fix for a failing Silver check: validated, dry-run before and after, never saved, one retry."""
import json

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import ai_config_service as ai
from app.services import check_fix_service as fix
from app.services import silver_service

SAVED = {"config": {
    "primary_keys": ["properties_code"],
    "columns": [{"name": "properties_time", "cast": "timestamp"}],
    "derived_columns": [],
    "row_filter": None,
    "custom_sql": None,
    "expectations": [{"name": "valid_time", "condition": "properties_time IS NOT NULL", "action": "warn"},
                     {"name": "valid_mag", "condition": "properties_mag >= -1", "action": "warn"}],
    "select_exprs": ["ignored"],
}}
BRONZE = [{"name": "properties_code", "type": "string"}, {"name": "properties_time", "type": "bigint"},
          {"name": "properties_mag", "type": "double"}, {"name": "_ingested_at", "type": "timestamp"}]

GOOD = {"verdict": "fix", "condition": "event_time IS NOT NULL", "action": "warn",
        "column_rules": [{"name": "properties_time", "cast": "bigint"}],
        "derived_columns": [{"name": "event_time", "expression": "timestamp_millis(cast(properties_time AS bigint))"}],
        "explanation": "The time is sent in milliseconds."}


@pytest.fixture
def fake(monkeypatch):
    replies, prompts, previews = [], [], []
    monkeypatch.setattr(silver_service, "get_source", lambda s: {"source_name": s, "bronze_columns": BRONZE,
                                                               "saved": SAVED if s == "geo" else None})

    def preview(source, config):
        previews.append(config)
        check = next(e for e in config.expectations if e.name == "valid_time")
        if "DROP" in check.condition.upper() or "boom" in check.condition:
            raise ValueError("Rule check failed: UNRESOLVED_COLUMN boom")
        failing = 219 if check.condition == "properties_time IS NOT NULL" else 0
        return {"final_rows": 219, "expectations": [{"name": e.name, "failing_rows": failing if e.name == "valid_time" else 0}
                                                    for e in config.expectations]}
    monkeypatch.setattr(silver_service, "preview", preview)
    monkeypatch.setattr(fix, "_failing_rows", lambda source, config, condition: [{"properties_time": "1797466102570"}])

    def chat(system, user):
        prompts.append(user)
        return replies.pop(0)
    monkeypatch.setattr(ai, "_chat", chat)
    return replies, prompts, previews


def test_fix_is_dry_run_before_and_after(fake):
    replies, prompts, previews = fake
    replies.append("```json\n" + json.dumps(GOOD) + "\n```")
    out = fix.suggest_fix("geo", "valid_time")
    assert out["verdict"] == "fix"
    assert out["before"]["failing_rows"] == 219 and out["after"]["failing_rows"] == 0
    assert out["after"]["condition"] == "event_time IS NOT NULL"
    assert {c["name"] for c in out["changes"]} == {"properties_time", "event_time"}
    assert out["config"]["derived_columns"][0]["name"] == "event_time"
    assert [e["name"] for e in out["config"]["expectations"]] == ["valid_time", "valid_mag"]  # other checks kept
    assert "select_exprs" not in out["config"]  # only the editable config goes back
    assert "1797466102570" in prompts[0] and "bigint" in prompts[0]  # the AI saw failing rows and types
    assert len(previews) == 2


def test_data_is_bad_changes_nothing(fake):
    replies, _, previews = fake
    replies.append(json.dumps({"verdict": "data_is_bad", "condition": "anything", "explanation": "Real nulls."}))
    out = fix.suggest_fix("geo", "valid_time")
    assert out["verdict"] == "data_is_bad" and out["changes"] == []
    assert out["after"]["condition"] == "properties_time IS NOT NULL"
    assert len(previews) == 1


@pytest.mark.parametrize("bad", [
    {"condition": "1=1; DROP TABLE x"},                                   # statement in a condition
    {"condition": "x > 0", "column_rules": [{"name": "ghost", "trim": True}]},  # unknown column
    {"condition": "x > 0", "column_rules": [{"name": "properties_mag", "drop": True}]},  # may not drop
    {"condition": "boom > 0"},                                            # fails in the dry run
    {"condition": "x > 0", "action": "explode"},                          # not an action
])
def test_invalid_fix_is_retried_once_then_refused(fake, bad):
    replies, prompts, _ = fake
    replies.extend([json.dumps(bad), "not json"])
    with pytest.raises(ValueError, match="didn't work"):
        fix.suggest_fix("geo", "valid_time")
    assert len(prompts) == 2 and "did not work" in prompts[1]


def test_retry_can_succeed(fake):
    replies, _, _ = fake
    replies.extend(["no json here", json.dumps(GOOD)])
    assert fix.suggest_fix("geo", "valid_time")["after"]["failing_rows"] == 0


def test_unknown_check_or_source(fake):
    with pytest.raises(ValueError, match="no check named"):
        fix.suggest_fix("geo", "ghost")
    with pytest.raises(ValueError, match="no saved Silver rules"):
        fix.suggest_fix("other", "valid_time")


def test_route(fake, monkeypatch):
    replies, _, _ = fake
    replies.append(json.dumps(GOOD))
    client = TestClient(app)
    r = client.post("/api/ai/suggest/check-fix", json={"source_name": "geo", "check": "valid_time"})
    assert r.status_code == 200 and r.json()["after"]["failing_rows"] == 0
    assert client.post("/api/ai/suggest/check-fix", json={"source_name": "geo", "check": "bad name"}).status_code == 422
    assert client.post("/api/ai/suggest/check-fix", json={"source_name": "geo", "check": "ghost"}).status_code == 400
