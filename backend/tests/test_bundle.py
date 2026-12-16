import io
import zipfile

import pytest

from app.services import bundle_service as b

SPEC = {"name": "dataflow_pipeline_rohit_demo", "catalog": "rohit_demo", "schema": "bronze",
        "serverless": True, "id": "abc", "configuration": {"dataflow.catalog": "rohit_demo"},
        "libraries": [{"notebook": {"path": "/Workspace/old/place"}}], "photon": None}


@pytest.fixture(autouse=True)
def fake(monkeypatch):
    monkeypatch.setattr(b.pipeline_service, "bronze_pipeline_spec", lambda source_path: dict(SPEC))
    monkeypatch.setattr(b.databricks_service, "current_host", lambda: "dbc-test.cloud.databricks.com")
    monkeypatch.setattr(b.pipeline_files, "dashboard_files",
                        lambda: {"dashboards/sales.sql": "-- Dashboard: sales\nSELECT 1;\n"})


def test_bundle_has_every_file():
    files = b.build_files()
    assert set(files) == {"databricks.yml", "resources/dataflow_pipeline.yml", "resources/dataflow_job.yml",
                          "src/bronze_pipeline.py", "src/silver_pipeline.py", "src/gold_pipeline.py",
                          "src/dashboards/sales.sql", "README.md"}
    assert 'name: "dataflow_rohit_demo"' in files["databricks.yml"]
    assert 'host: "https://dbc-test.cloud.databricks.com"' in files["databricks.yml"]
    assert 'mode: "development"' in files["databricks.yml"]


def test_pipeline_points_at_the_three_layer_files_and_drops_ids():
    text = b.build_files()["resources/dataflow_pipeline.yml"]
    for layer in ("bronze", "silver", "gold"):
        assert f'path: "../src/{layer}_pipeline.py"' in text
    assert "dashboards" not in text  # dashboard queries are not pipeline code
    assert "/Workspace/old/place" not in text and "abc" not in text and "photon" not in text
    assert '"dataflow.catalog": ' in text or 'dataflow.catalog: "rohit_demo"' in text


def test_job_runs_the_pipeline():
    assert "${resources.pipelines.dataflow_pipeline.id}" in b.build_files()["resources/dataflow_job.yml"]


def test_no_credentials_in_the_zip():
    data, name = b.build_zip()
    assert name == "dataflow_rohit_demo_bundle.zip"
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        text = "".join(archive.read(n).decode() for n in archive.namelist() if not n.endswith(".py"))
    assert "dapi" not in text and "token" not in text.lower()


def test_yaml_writer_round_trips():
    yaml = pytest.importorskip("yaml")
    value = {"a": {"b": [{"c": "x", "d": {"e": True}}], "f": {}, "g": "${x.y}"}}
    assert yaml.safe_load("\n".join(b.to_yaml(value))) == value


def test_readme_explains_the_layers_and_the_bundle():
    readme = b.build_files()["README.md"]
    for words in ("## How it works", "## Architecture", "## Implementation", "## Deploy this bundle",
                  "silver_pipeline.py", "databricks bundle deploy"):
        assert words in readme
