"""Saved API sources and how they become tasks of the scheduled job."""
import types

import pytest
from databricks.sdk.service.jobs import RunIf

from app.schemas.schedule import ScheduleRequest
from app.services import api_notebook_service, api_saved_service as saved, api_source_service, schedule_service

PUBLIC = [(2, 1, 6, "", ("93.184.216.34", 443))]


@pytest.fixture
def db(monkeypatch):
    """A tiny in-memory stand-in for the api_sources table."""
    rows: dict[str, dict] = {}
    calls = {"sql": [], "resync": 0}

    def execute(sql, params=None):
        calls["sql"].append(sql.split()[0])
        p = params or {}
        if sql.lstrip().startswith("MERGE"):
            old = rows.get(p["name"], {})
            rows[p["name"]] = {
                "source_name": p["name"], "url": p["url"], "records_path": p["path"], "layout": p["layout"],
                "keep_json": p["keep"], "auth_header": p["header"], "incremental_column": p["inc"], "on_schedule": p["on"],
                "last_watermark": old.get("last_watermark") if old.get("incremental_column") == p["inc"] else None,
                "last_rows": old.get("last_rows"), "last_fetched_at": None}
        elif sql.lstrip().startswith("UPDATE"):
            if "on_schedule" in sql:
                rows[p["name"]]["on_schedule"] = p["on"]
            if "last_watermark = NULL" in sql:
                rows[p["name"]]["last_watermark"] = None
        elif sql.lstrip().startswith("DELETE"):
            rows.pop(p["name"], None)

    def query(sql, params=None):
        if params and "name" in params:
            return [dict(rows[params["name"]])] if params["name"] in rows else []
        return [dict(r) for _, r in sorted(rows.items())]

    monkeypatch.setattr(saved.databricks_service, "execute_statement", execute)
    monkeypatch.setattr(saved.databricks_service, "query_rows", query)
    monkeypatch.setattr(api_source_service.socket, "getaddrinfo", lambda *a, **k: PUBLIC)
    monkeypatch.setattr(schedule_service, "resync", lambda: calls.__setitem__("resync", calls["resync"] + 1))
    return rows, calls


def test_save_list_and_schedule_params(db):
    rows, calls = db
    out = saved.save("weather_delhi", "https://api.open-meteo.com/v1/forecast", "hourly", "columns", ["latitude"],
                     incremental_column="time")
    assert out["keep"] == ["latitude"] and out["on_schedule"] is True and calls["resync"] == 1
    saved.save("crypto", "https://api.coingecko.com/api/v3/coins/markets", on_schedule=False)
    params = saved.scheduled_params()
    assert [p["source_name"] for p in params] == ["weather_delhi"]  # only sources on the schedule
    p = params[0]
    assert p["run_pipeline"] == "no" and p["use_ai"] == "no" and p["incremental_column"] == "time"
    assert p["records_path"] == "hourly" and p["layout"] == "columns" and "api_key" not in p


def test_changing_the_incremental_column_resets_the_watermark(db):
    rows, _ = db
    saved.save("w", "https://x.example.com/a", incremental_column="time")
    rows["w"]["last_watermark"] = "t9"
    saved.save("w", "https://x.example.com/b", incremental_column="time")
    assert rows["w"]["last_watermark"] == "t9"  # same column: keep it
    saved.save("w", "https://x.example.com/b", incremental_column="id")
    assert rows["w"]["last_watermark"] is None
    rows["w"]["last_watermark"] = "5"
    assert saved.reset_watermark("w")["last_watermark"] is None


def test_toggle_remove_and_unknown(db):
    rows, calls = db
    saved.save("w", "https://x.example.com/a")
    assert saved.set_on_schedule("w", False)["on_schedule"] is False
    saved.remove("w")
    assert "w" not in rows and calls["resync"] == 3
    with pytest.raises(ValueError, match="not a saved API source"):
        saved.run_now("w")


@pytest.mark.parametrize("kwargs", [{"url": "http://x.example.com"}, {"incremental_column": "a b"},
                                    {"layout": "sql"}, {"records_path": "x;drop"}])
def test_save_validates(db, kwargs):
    with pytest.raises(ValueError):
        saved.save("w", **{"url": "https://x.example.com", **kwargs})


def test_run_now_uses_the_saved_plan(db, monkeypatch):
    seen = {}
    monkeypatch.setattr(api_notebook_service, "start_run", lambda *a, **k: seen.update(args=a, kwargs=k) or {"run_id": 1})
    saved.save("w", "https://x.example.com/a", "data.items", "rows", incremental_column="id")
    saved.run_now("w", run_pipeline=False)
    assert seen["args"][:4] == ("w", "https://x.example.com/a", "data.items", "rows")
    assert seen["kwargs"] == {"use_ai": False, "run_pipeline": False, "incremental_column": "id"}


def test_job_runs_api_sources_one_by_one_then_the_pipeline():
    params = [{"source_name": "a"}, {"source_name": "b"}]
    settings = schedule_service._settings("pipe1", ScheduleRequest(), "/nb/api_to_table", params)
    keys = [t.task_key for t in settings.tasks]
    assert keys == ["api_a", "api_b", "refresh_pipeline"]
    a, b, pipe = settings.tasks
    assert a.depends_on is None and a.notebook_task.notebook_path == "/nb/api_to_table"
    assert b.depends_on[0].task_key == "api_a" and b.run_if == RunIf.ALL_DONE
    assert pipe.depends_on[0].task_key == "api_b" and pipe.run_if == RunIf.ALL_DONE
    alone = schedule_service._settings("pipe1", ScheduleRequest())
    assert [t.task_key for t in alone.tasks] == ["refresh_pipeline"] and alone.tasks[0].depends_on is None


def test_resync_keeps_the_schedule(monkeypatch):
    sched = ScheduleRequest(frequency="hourly", every_hours=6, timezone="Asia/Kolkata", alert_emails=["a@b.co"])
    saved_with = {}
    monkeypatch.setattr(schedule_service, "_find_job", lambda: types.SimpleNamespace(job_id=1))
    monkeypatch.setattr(schedule_service, "get_schedule", lambda: {"schedule": sched.model_dump()})
    monkeypatch.setattr(schedule_service, "save_schedule", lambda s: saved_with.setdefault("s", s))
    schedule_service.resync()
    assert saved_with["s"] == sched
    monkeypatch.setattr(schedule_service, "_find_job", lambda: None)
    assert schedule_service.resync() is None
