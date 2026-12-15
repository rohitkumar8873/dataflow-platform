import io
import json
import zipfile

import pytest

from app.services import project_service as p


@pytest.fixture(autouse=True)
def fake(monkeypatch):
    monkeypatch.setattr(p.bundle_service, "build_files",
                        lambda: {"databricks.yml": 'bundle:\n  name: "dataflow_rohit_demo"\n', "README.md": "x"})
    monkeypatch.setattr(p.bronze_service, "list_sources", lambda: [{"source_name": "company_data", "file_format": "csv"}])
    monkeypatch.setattr(p.silver_service, "list_configs",
                        lambda: [{"source_name": "company_data", "config": {"primary_keys": ["company_id"]}}])
    monkeypatch.setattr(p.gold_service, "list_configs", lambda: [{"gold_name": "by_city", "config": {"group_by": ["city"]}}])
    monkeypatch.setattr(p.dashboard_service, "list_dashboards", lambda: [{"name": "sales"}, {"name": "broken"}])

    def get_dashboard(name):
        if name == "broken":
            raise LookupError("gone")
        return {"name": name, "widgets": [{"type": "bar"}]}

    monkeypatch.setattr(p.dashboard_service, "get_dashboard", get_dashboard)


def test_every_part_is_in_the_project():
    files = p.build_files()
    assert "bundle/databricks.yml" in files and "README.md" in files
    assert json.loads(files["configs/silver_configs/company_data.json"])["config"]["primary_keys"] == ["company_id"]
    assert "configs/bronze_sources/company_data.json" in files
    assert "configs/gold_configs/by_city.json" in files
    assert json.loads(files["configs/dashboards/sales.json"])["widgets"] == [{"type": "bar"}]
    assert json.loads(files["configs/dashboards/broken.json"]) == {"name": "broken"}  # list entry kept
    assert "- `configs/dashboards/`: 2 item(s)" in files["README.md"]


def test_zip_name_and_folder():
    archive_bytes, name = p.build_zip()
    assert name == "dataflow_rohit_demo_project.zip"
    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        assert "dataflow_rohit_demo_project/configs/gold_configs/by_city.json" in archive.namelist()


def test_a_token_like_value_stops_the_export(monkeypatch):
    monkeypatch.setattr(p.gold_service, "list_configs", lambda: [{"gold_name": "x", "note": "dapi" + "0123456789abcdef0123"}])
    with pytest.raises(ValueError, match="token-like"):
        p.build_files()


def test_unsafe_names_become_safe_file_names(monkeypatch):
    monkeypatch.setattr(p.gold_service, "list_configs", lambda: [{"gold_name": "../../etc/passwd"}])
    assert any(path.startswith("configs/gold_configs/.._.._etc_passwd") for path in p.build_files())
