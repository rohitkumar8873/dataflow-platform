"""The generated 'API to table' notebook, run here with stand-ins for dbutils, spark and Databricks."""
import ast
import json
import types

import pytest

from app.services import api_notebook_service as nb
from app.services import api_source_service as api

OPEN_METEO = {"latitude": 28.6, "hourly_units": {"time": "iso8601"},
              "hourly": {"time": ["t1", "t2"], "temperature_2m": [20.1, 19.5]}}


def test_notebook_is_valid_python_without_secrets():
    source = nb.build_notebook()
    assert source.startswith("# Databricks notebook source")
    ast.parse(source)
    assert "def apply_plan" in source and "dbutils.secrets.get" in source
    assert "api_key" not in source.split("dbutils.widgets")[1]  # no widget for a key


class _Exit(Exception):
    pass


def run_notebook(monkeypatch, tmp_path, payload, widgets, ai_reply=None, fail_fetch=False, watermark=None):
    values, out, sqls = {}, {}, []

    def sql(query, args=None):
        sqls.append((query, args))
        if query.startswith("SELECT last_watermark"):
            return types.SimpleNamespace(collect=lambda: [[watermark]] if watermark else [])
        return None

    class Widgets:
        def text(self, key, default, label=""):
            values.setdefault(key, default)

        def dropdown(self, key, default, choices, label=""):
            values.setdefault(key, default)

        def get(self, key):
            return values[key]

    def exit_(value):
        out.update(json.loads(value))
        raise _Exit

    def no_secret(scope, key):
        out["secret_key_name"] = key
        raise KeyError(key)

    values.update(widgets, landing_root=str(tmp_path))
    dbutils = types.SimpleNamespace(widgets=Widgets(), secrets=types.SimpleNamespace(get=no_secret),
                                    notebook=types.SimpleNamespace(exit=exit_))

    class Response:
        status_code = 200
        content = json.dumps(payload).encode()

        def json(self):
            return payload

    def fake_get(url, **kwargs):
        assert kwargs["allow_redirects"] is False
        if fail_fetch:
            raise nb_requests.exceptions.ConnectionError("blocked")
        return Response()

    import requests as nb_requests
    monkeypatch.setattr(nb_requests, "get", fake_get)

    class Client:
        pipelines = types.SimpleNamespace(
            list_pipelines=lambda filter: [types.SimpleNamespace(name=values["pipeline_name"], pipeline_id="p1")],
            start_update=lambda pipeline_id: types.SimpleNamespace(update_id="u1"))
        serving_endpoints = types.SimpleNamespace(query=lambda **kw: types.SimpleNamespace(
            choices=[types.SimpleNamespace(message=types.SimpleNamespace(content=ai_reply or ""))]))

    import databricks.sdk
    monkeypatch.setattr(databricks.sdk, "WorkspaceClient", Client)
    scope = {"dbutils": dbutils, "display": lambda df: None,
             "spark": types.SimpleNamespace(sql=sql)}
    with pytest.raises(_Exit):
        exec(compile(nb.build_notebook(), "notebook", "exec"), scope)
    return out, sqls


def test_notebook_uses_the_ai_plan_lands_registers_and_runs(monkeypatch, tmp_path):
    reply = '```json\n{"layout": "columns", "path": "hourly", "keep": ["latitude"], "explanation": "hourly data"}\n```'
    out, sqls = run_notebook(monkeypatch, tmp_path, OPEN_METEO,
                             {"source_name": "weather_delhi", "url": "https://api.open-meteo.com/v1/forecast"}, reply)
    assert out["plan_from"] == "the AI" and out["rows"] == 2 and out["pipeline_update_id"] == "u1"
    with open(out["stored_path"]) as f:
        assert f.read().splitlines() == ["time,temperature_2m,latitude", "t1,20.1,28.6", "t2,19.5,28.6"]
    insert, merge, state = sqls
    assert state[0].startswith("UPDATE") and state[1] == {"last_rows": 2, "source": "weather_delhi"}
    assert "INSERT INTO" in insert[0] and insert[1]["source"] == "weather_delhi"
    assert "MERGE INTO" in merge[0] and merge[1]["target"].endswith(".weather_delhi")
    assert out["secret_key_name"].startswith("api_") and out["secret_key_name"].endswith("_weather_delhi")


def test_incremental_lands_only_newer_rows_and_moves_the_watermark(monkeypatch, tmp_path):
    out, sqls = run_notebook(monkeypatch, tmp_path, OPEN_METEO,
                             {"source_name": "w", "url": "https://x.example.com", "use_ai": "no", "run_pipeline": "no",
                              "incremental_column": "time"}, watermark="t1")
    assert out["rows"] == 1 and out["watermark"] == "t2"
    with open(out["stored_path"]) as f:
        assert f.read().splitlines() == ["time,temperature_2m", "t2,19.5"]
    update = [s for s in sqls if s[0].startswith("UPDATE")][0]
    assert update[1] == {"last_rows": 1, "last_watermark": "t2", "source": "w"}


def test_incremental_with_nothing_new_lands_nothing(monkeypatch, tmp_path):
    out, sqls = run_notebook(monkeypatch, tmp_path, OPEN_METEO,
                             {"source_name": "w", "url": "https://x.example.com", "use_ai": "no",
                              "incremental_column": "time"}, watermark="t2")
    assert out["rows"] == 0 and out["skipped"] == "no new rows" and out["pipeline_update_id"] is None
    assert not any("INSERT" in s[0] or "MERGE" in s[0] for s in sqls)
    assert list(tmp_path.iterdir()) == []


def test_bad_ai_answer_falls_back_to_rules(monkeypatch, tmp_path):
    out, _ = run_notebook(monkeypatch, tmp_path, OPEN_METEO,
                          {"source_name": "w", "url": "https://x.example.com", "run_pipeline": "no"},
                          '{"layout": "rows", "path": "hourly_units.time"}')
    assert out["plan_from"] == "DataFlow's rules" and out["plan"]["path"] == "hourly"
    assert out["pipeline_update_id"] is None


def test_blocked_site_gets_a_clear_message(monkeypatch, tmp_path):
    with pytest.raises(RuntimeError, match="Free Edition"):
        run_notebook(monkeypatch, tmp_path, {}, {"source_name": "w", "url": "https://x.example.com"}, fail_fetch=True)


@pytest.mark.parametrize("url", ["http://x.example.com", "https://user:pw@x.example.com"])
def test_notebook_refuses_unsafe_urls(monkeypatch, tmp_path, url):
    with pytest.raises(ValueError):
        run_notebook(monkeypatch, tmp_path, {}, {"source_name": "w", "url": url})


@pytest.fixture
def client(monkeypatch):
    calls = {}

    class Jobs:
        def submit(self, **kw):
            calls["submit"] = kw
            return types.SimpleNamespace(response=types.SimpleNamespace(run_id=42))

        def get_run(self, run_id):
            return types.SimpleNamespace(
                run_name=calls.get("run_name", calls["submit"]["run_name"] if "submit" in calls else "other"),
                state=types.SimpleNamespace(life_cycle_state=types.SimpleNamespace(value="TERMINATED"),
                                            result_state=types.SimpleNamespace(value="SUCCESS"), state_message=""),
                run_page_url="https://dbc/run/42", tasks=[types.SimpleNamespace(run_id=43)])

        def get_run_output(self, run_id):
            return types.SimpleNamespace(error=None, notebook_output=types.SimpleNamespace(result='{"rows": 2}'))

    class Workspace:
        def mkdirs(self, path):
            calls["mkdirs"] = path

        def upload(self, path, content, **kw):
            calls["uploaded"] = path

    fake = types.SimpleNamespace(jobs=Jobs(), workspace=Workspace())
    monkeypatch.setattr(nb.databricks_service, "get_workspace_client", lambda: fake)
    monkeypatch.setattr(api.socket, "getaddrinfo", lambda *a, **k: [(2, 1, 6, "", ("93.184.216.34", 443))])
    return calls


def test_start_run_deploys_and_submits_without_the_key(client):
    out = nb.start_run("weather_delhi", "https://api.open-meteo.com/v1/forecast", keep=["latitude"])
    params = client["submit"]["tasks"][0].notebook_task.base_parameters
    assert out["run_id"] == 42 and out["ok"] and out["output"] == {"rows": 2}
    assert client["uploaded"].endswith("/notebooks/api_to_table")
    assert params["source_name"] == "weather_delhi" and params["keep"] == "latitude" and params["run_pipeline"] == "yes"
    assert not any("key" in k and k != "keep" for k in params)


@pytest.mark.parametrize("kwargs", [{"source_name": "Bad Name"}, {"url": "http://x.example.com"},
                                    {"records_path": "a; DROP"}, {"auth_header": "X Bad"}])
def test_start_run_validates_input(client, kwargs):
    with pytest.raises(ValueError):
        nb.start_run(**{"source_name": "w", "url": "https://x.example.com", **kwargs})


def test_status_only_for_our_runs(client):
    client["run_name"] = "someone_elses_job"
    with pytest.raises(ValueError, match="not started by DataFlow"):
        nb.run_status(7)
