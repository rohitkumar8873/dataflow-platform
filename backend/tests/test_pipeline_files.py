"""The pipeline folder: three layer files, a README and one SQL file per dashboard."""
from app.services import pipeline_files, pipeline_service


def test_three_layer_files_each_define_only_their_layer():
    sources = pipeline_files.layer_sources()
    assert list(sources) == ["bronze_pipeline.py", "silver_pipeline.py", "gold_pipeline.py"]
    assert "cloudFiles" in sources["bronze_pipeline.py"] and "silver_config" not in sources["bronze_pipeline.py"]
    assert "silver_config_table" in sources["silver_pipeline.py"] and "cloudFiles" not in sources["silver_pipeline.py"]
    assert "gold_config_table" in sources["gold_pipeline.py"] and "silver_config" not in sources["gold_pipeline.py"]


def test_pipeline_spec_lists_all_three_files_and_the_folder():
    spec = pipeline_service.bronze_pipeline_spec("/Workspace/dataflow/pipelines")
    paths = [lib.file.path for lib in spec["libraries"]]
    assert paths == [f"/Workspace/dataflow/pipelines/{n}" for n in pipeline_files.LAYER_FILES]
    assert spec["root_path"] == "/Workspace/dataflow/pipelines"


def test_dashboard_files_hold_one_query_per_chart(monkeypatch):
    boards = [{"dashboard_name": "Sales KPIs", "charts": [
        {"title": "Revenue by city", "type": "bar", "table": "sales_by_city", "dimension": "city",
         "metric": "revenue", "agg": "sum"},
        {"title": "Broken", "type": "kpi", "table": "not_built", "metric": "x", "agg": "sum"},
    ]}]
    monkeypatch.setattr(pipeline_files.dashboard_service, "list_dashboards", lambda: boards)

    def fake_sql(chart):
        if chart.table == "not_built":
            raise ValueError("Gold table 'not_built' hasn't been built yet.")
        return "SELECT city AS label, sum(revenue) AS value FROM gold.sales_by_city GROUP BY city"
    monkeypatch.setattr(pipeline_files.dashboard_service, "chart_sql", fake_sql)

    files = pipeline_files.dashboard_files()
    text = files["dashboards/Sales_KPIs.sql"]
    assert "-- Chart 1: Revenue by city (bar)" in text and "GROUP BY city;" in text
    assert "-- Chart 2: Broken: query not available (Gold table 'not_built' hasn't been built yet.)" in text
    assert "NOT part of the pipeline" in text


def test_no_dashboards_table_yet_means_no_files(monkeypatch):
    def fail():
        raise RuntimeError("no warehouse")
    monkeypatch.setattr(pipeline_files.dashboard_service, "list_dashboards", fail)
    assert pipeline_files.dashboard_files() == {}


def test_readme_names_every_file():
    text = pipeline_files.readme()
    for name in ("bronze_pipeline.py", "silver_pipeline.py", "gold_pipeline.py", "dashboards/*.sql"):
        assert name in text


class FakePipelines:
    def __init__(self):
        self.updated, self.created = [], []

    def update(self, pipeline_id, **spec):
        self.updated.append((pipeline_id, spec["name"]))

    def create(self, **spec):
        self.created.append(spec["name"])


class FakeClient:
    def __init__(self):
        self.pipelines = FakePipelines()


def test_deploy_renames_a_pipeline_that_still_has_the_old_name(monkeypatch):
    s = pipeline_service.get_settings()
    client = FakeClient()
    monkeypatch.setattr(pipeline_service, "get_workspace_client", lambda: client)
    monkeypatch.setattr(pipeline_service, "upload_pipeline_folder", lambda c, folder: ["bronze_pipeline.py"])
    monkeypatch.setattr(pipeline_service, "find_pipeline_id",
                        lambda name: "old-id" if name == s.databricks_legacy_pipeline_name else None)

    result = pipeline_service.deploy_bronze_pipeline()
    assert result["action"] == "updated" and result["pipeline_id"] == "old-id"
    assert client.pipelines.updated == [("old-id", s.databricks_bronze_pipeline_name)]
    assert client.pipelines.created == []
    assert s.databricks_bronze_pipeline_name.startswith("dataflow_medallion")


def test_registering_an_old_excel_upload_says_how_to_fix_it(monkeypatch):
    from app.services import bronze_service
    monkeypatch.setattr(bronze_service.databricks_service, "query_rows",
                        lambda sql, params=None: [{"file_type": "xlsx", "files": 1}])
    try:
        bronze_service.register_source("store_inventory_test")
    except ValueError as error:
        assert "Upload the file again" in str(error) and "stored as CSV" in str(error)
    else:
        raise AssertionError("an Excel upload must not be registered")


def test_bronze_reads_only_files_of_the_source_type():
    code = pipeline_files.layer_sources()["bronze_pipeline.py"]
    assert '.option("pathGlobFilter", only_files_of(source["file_format"]))' in code
    start = code.index("def only_files_of")
    namespace = {}
    exec(code[start:code.index("def define_bronze_table")], namespace)  # noqa: S102 - the helper has no Spark in it
    assert namespace["only_files_of"]("csv") == "*.{[cC][sS][vV]}"
    assert namespace["only_files_of"]("json") == "*.{[jJ][sS][oO][nN],[jJ][sS][oO][nN][lL],[nN][dD][jJ][sS][oO][nN]}"
