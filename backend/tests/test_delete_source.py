import types

import pytest
from databricks.sdk.errors import NotFound

from app.services import api_saved_service, api_source_service, db_source_service, gold_service, pipeline_service
from app.services import silver_service
from app.services import source_service as svc


class FakeFiles:
    def __init__(self, tree):
        self.tree, self.deleted, self.removed_dirs = tree, [], []

    def list_directory_contents(self, path):
        if path not in self.tree:
            raise NotFound(path)
        return [types.SimpleNamespace(path=p, is_directory=p in self.tree) for p in self.tree[path]]

    def delete(self, path):
        self.deleted.append(path)

    def delete_directory(self, path):
        self.removed_dirs.append(path)


@pytest.fixture
def world(monkeypatch):
    state = {"uploads": 2, "bronze": True, "silver": [], "gold": [], "busy": False, "sql": [], "keys": []}
    root = f"{svc._landing_dir('weather_delhi')}"
    files = FakeFiles({root: [f"{root}/2026"], f"{root}/2026": [f"{root}/2026/a.csv", f"{root}/2026/b.csv"]})

    def query_rows(sql, params=None):
        if "COUNT(*)" in sql:
            return [{"n": state["uploads"], "bytes": 1234}]
        return [{"target_table": "demo1.bronze.weather_delhi"}] if state["bronze"] else []

    monkeypatch.setattr(svc.databricks_service, "query_rows", query_rows)
    monkeypatch.setattr(svc.databricks_service, "execute_statement", lambda sql, params=None: state["sql"].append((sql, params)))
    monkeypatch.setattr(svc.databricks_service, "get_workspace_client", lambda: types.SimpleNamespace(files=files))
    monkeypatch.setattr(silver_service, "list_configs", lambda: [{"source_name": s} for s in state["silver"]])
    monkeypatch.setattr(gold_service, "list_configs", lambda: state["gold"])
    monkeypatch.setattr(pipeline_service, "get_bronze_status", lambda: {"update": {"is_active": state["busy"]}})
    monkeypatch.setattr(api_source_service, "delete_key", lambda name: state["keys"].append(name))
    monkeypatch.setattr(api_saved_service, "remove", lambda name, missing_ok=False: state.setdefault("saved", []).append(name))
    monkeypatch.setattr(db_source_service, "remove", lambda name, missing_ok=False: state.setdefault("db_saved", []).append(name))
    return state, files, root


def test_check_changes_nothing(world):
    state, files, root = world
    out = svc.delete_check("weather_delhi")
    assert out == {"source_name": "weather_delhi", "files": 2, "bytes": 1234, "landing_dir": root,
                   "bronze_table": "demo1.bronze.weather_delhi", "blockers": []}
    assert state["sql"] == [] and files.deleted == []


def test_delete_removes_files_rows_setup_and_key(world):
    state, files, root = world
    out = svc.delete_source("weather_delhi", " Weather_Delhi ")
    assert files.deleted == [f"{root}/2026/a.csv", f"{root}/2026/b.csv"]
    assert files.removed_dirs == [f"{root}/2026", root]  # children before parents
    assert [s.split()[2] for s, _ in state["sql"]] == [svc.uploads_table(), svc_bronze_table()]
    assert all(p == {"name": "weather_delhi"} for _, p in state["sql"])
    assert state["keys"] == ["weather_delhi"] and state["saved"] == ["weather_delhi"] and out["deleted_files"] == 2
    assert state["db_saved"] == ["weather_delhi"]  # a saved database source and its login go too
    assert "next time the pipeline runs" in out["note"]


def svc_bronze_table():
    from app.services import bronze_service

    return bronze_service.bronze_config_table()


def test_wrong_confirmation_deletes_nothing(world):
    state, files, _ = world
    with pytest.raises(ValueError, match="Type the source name"):
        svc.delete_source("weather_delhi", "weather")
    assert files.deleted == [] and state["sql"] == []


@pytest.mark.parametrize("change, message", [
    ({"silver": ["weather_delhi"]}, "Silver rules"),
    ({"gold": [{"gold_name": "daily_temp", "config": {"base": "weather_delhi"}}]}, "daily_temp"),
    ({"gold": [{"gold_name": "joined", "config": {"base": "x", "join": {"source": "weather_delhi"}}}]}, "joined"),
    ({"busy": True}, "pipeline is running"),
])
def test_blockers_stop_the_delete(world, change, message):
    state, files, _ = world
    state.update(change)
    assert any(message in b for b in svc.delete_check("weather_delhi")["blockers"])
    with pytest.raises(ValueError, match=message):
        svc.delete_source("weather_delhi", "weather_delhi")
    assert files.deleted == [] and state["sql"] == []


def test_unknown_or_unsafe_names(world):
    state, _, _ = world
    state.update(uploads=0, bronze=False)
    with pytest.raises(ValueError, match="no source"):
        svc.delete_source("nothing_here", "nothing_here")
    with pytest.raises(ValueError):
        svc.delete_check("bad name; drop")
