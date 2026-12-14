"""Databricks SQL errors become clear 400 answers (with CORS headers), not 500 crashes."""
from databricks.sql.exc import ServerOperationError
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.errors import friendly_sql_error, register_error_handlers

mini = FastAPI()
register_error_handlers(mini)


@mini.get("/boom")
def boom():
    raise ServerOperationError("[TABLE_OR_VIEW_NOT_FOUND] The table `dataflow`.`metadata`.`gold_configs` cannot be found.\nSearch path: ...")


def test_missing_table_points_to_setup():
    r = TestClient(mini).get("/boom")
    assert r.status_code == 400
    assert "TABLE_OR_VIEW_NOT_FOUND" in r.json()["detail"] and "Workspace setup" in r.json()["detail"]
    assert "Search path" not in r.json()["detail"]  # first line only


def test_other_sql_errors_are_short():
    assert friendly_sql_error(RuntimeError("[DIVIDE_BY_ZERO] Division by zero.\nmore")) == \
        "Databricks query failed: [DIVIDE_BY_ZERO] Division by zero."
