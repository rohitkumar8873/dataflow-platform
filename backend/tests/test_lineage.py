"""Lineage graph: built only from the metadata tables, no Databricks calls in these tests."""
import pytest

from app.services import lineage_service as ls

GOLD_SQL = (
    "SELECT b.`city` AS `city`, SUM(b.`total`) AS `revenue` FROM `dataflow`.`silver`.`orders` AS b "
    "LEFT JOIN `dataflow`.`silver`.`customers` AS j ON b.`customer_id` = j.`customer_id` GROUP BY b.`city`"
)


@pytest.fixture
def metadata(monkeypatch):
    monkeypatch.setattr(ls, "_upload_sources", lambda: [
        {"source_name": "orders", "file_count": 2, "file_type": "csv", "latest_file": "orders.csv",
         "last_uploaded_at": "2026-12-16"},
        {"source_name": "weather", "file_count": 1, "file_type": "csv", "latest_file": "weather_api.csv",
         "last_uploaded_at": "2026-12-16"},
    ])
    monkeypatch.setattr(ls.bronze_service, "list_sources", lambda: [
        {"source_name": "orders", "target_table": "dataflow.bronze.orders", "file_format": "csv", "enabled": True},
        {"source_name": "weather", "target_table": "dataflow.bronze.weather", "file_format": "csv", "enabled": False},
    ])
    monkeypatch.setattr(ls.silver_service, "list_configs", lambda: [
        {"source_name": "orders", "config": {"primary_keys": ["order_id"], "expectations": [{"name": "a"}]}},
    ])
    monkeypatch.setattr(ls.gold_service, "list_configs", lambda: [
        {"gold_name": "sales_by_city", "target_table": "dataflow.gold.sales_by_city", "config": {"sql": GOLD_SQL}},
    ])
    monkeypatch.setattr(ls.dashboard_service, "list_dashboards", lambda: [
        {"dashboard_name": "Sales", "charts": [{"title": "Revenue", "table": "sales_by_city"},
                                               {"title": "Count", "table": "sales_by_city"}]},
    ])


def test_graph_links_every_layer_left_to_right(metadata):
    graph = ls.build_lineage()
    edges = {(e["from"], e["to"]) for e in graph["edges"]}
    assert ("source:orders", "bronze:orders") in edges
    assert ("bronze:orders", "silver:orders") in edges
    assert ("silver:orders", "gold:sales_by_city") in edges
    assert ("silver:customers", "gold:sales_by_city") in edges  # read through the join in the SQL
    assert ("gold:sales_by_city", "dashboard:Sales") in edges
    assert len(edges) == len(graph["edges"])  # two charts on one table give one edge
    assert graph["warnings"] == []


def test_node_details_and_order(metadata):
    graph = ls.build_lineage()
    nodes = {n["id"]: n for n in graph["nodes"]}
    assert nodes["source:weather"]["details"]["kind"] == "api"
    assert nodes["bronze:weather"]["details"]["enabled"] is False
    assert nodes["silver:orders"]["details"]["checks"] == 1
    assert nodes["dashboard:Sales"]["details"]["charts"] == ["Revenue", "Count"]
    layers = [n["layer"] for n in graph["nodes"]]
    assert layers == sorted(layers, key=ls.LAYERS.index)


def test_one_failing_metadata_read_keeps_the_rest(metadata, monkeypatch):
    def boom():
        raise RuntimeError("warehouse asleep")
    monkeypatch.setattr(ls.dashboard_service, "list_dashboards", boom)
    graph = ls.build_lineage()
    assert any(w.startswith("Dashboards:") for w in graph["warnings"])
    assert any(n["layer"] == "gold" for n in graph["nodes"])
    assert not any(n["layer"] == "dashboard" for n in graph["nodes"])


def test_gold_inputs_from_form_and_sql():
    assert ls.gold_inputs({"base": "Orders", "join": {"source": "customers"}}) == {"orders", "customers"}
    assert ls.silver_sources_in_sql("not sql at all (((") == set()
    assert ls.silver_sources_in_sql("SELECT * FROM dataflow.gold.x") == set()


def test_table_stats_rejects_unknown_layer_and_explains_missing_table(monkeypatch):
    with pytest.raises(ValueError, match="no table"):
        ls.table_stats("dashboard", "x")

    def missing(sql, params=None):
        raise RuntimeError("[TABLE_OR_VIEW_NOT_FOUND] nope")
    monkeypatch.setattr(ls.databricks_service, "query_rows", missing)
    with pytest.raises(ValueError, match="Run the pipeline first"):
        ls.table_stats("silver", "orders")
