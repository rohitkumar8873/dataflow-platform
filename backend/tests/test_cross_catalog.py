"""Gold reading Silver tables from another catalog: SQL, labels, reader notes, lineage."""
import pytest

from app.schemas.gold import GoldConfigRequest
from app.services import cross_catalog_service as cc
from app.services import databricks_service, gold_service, lineage_service
from app.services.gold_service import compile_config


def gold(**overrides) -> GoldConfigRequest:
    spec = {"base": "orders", "group_by": ["segment"],
            "measures": [{"name": "revenue", "func": "sum", "column": "total_amount"}],
            "join": {"source": "customers", "catalog": "CRM", "left_key": "customer_id", "right_key": "customer_id"}}
    return GoldConfigRequest(**{**spec, **overrides})


def test_join_reads_the_other_catalog(fake_silver):
    out = compile_config(gold())
    assert "JOIN `crm`.`silver`.`customers` AS j1" in out["sql"]
    assert out["joins"][0]["catalog"] == "crm" and out["base_catalog"] is None and out["join"] is None
    assert "j1.`segment`" in out["sql"]


def test_this_catalog_by_name_is_the_same_as_none(fake_silver):
    here = gold_service.get_settings().databricks_catalog
    out = compile_config(gold(base_catalog=here, join=None, group_by=["category"]))
    assert out["base_catalog"] is None


def test_same_source_in_two_catalogs_is_a_valid_join():
    config = gold(join={"source": "orders", "catalog": "crm", "left_key": "order_id", "right_key": "order_id"})
    assert config.joins[0].catalog == "crm"
    with pytest.raises(ValueError, match="used once"):
        gold(join={"source": "orders", "left_key": "order_id", "right_key": "order_id"})


def test_bad_catalog_name_and_missing_table(fake_silver):
    with pytest.raises(ValueError):
        gold(base_catalog="bad-name")
    with pytest.raises(ValueError, match="not in Silver orders or crm.customers"):
        compile_config(gold(group_by=["nope"]))
    with pytest.raises(ValueError, match="doesn't exist"):
        compile_config(gold(join={"source": "ghost", "catalog": "crm", "left_key": "a", "right_key": "b"}))


def test_reader_rows_move_with_the_config(monkeypatch):
    calls = []
    monkeypatch.setattr(databricks_service, "execute_statement", lambda sql, params=None: calls.append((sql, params)))
    old = {"base": "orders", "join": {"source": "customers", "catalog": "crm"}}
    new = {"base": "orders", "base_catalog": "sales"}
    assert cc.sync("mix", old, new) == []
    deletes = [c for c in calls if c[0].startswith("DELETE")]
    merges = [c for c in calls if "MERGE" in c[0]]
    assert "`crm`" in deletes[0][0] and deletes[0][1]["source"] == "customers"
    assert "`sales`" in merges[0][0] and merges[0][1] == {"source": "orders", "reader": f"{gold_service.get_settings().databricks_catalog}.mix"}


def test_no_write_access_is_a_note_not_an_error(monkeypatch):
    def refuse(sql, params=None):
        raise RuntimeError("PERMISSION_DENIED")
    monkeypatch.setattr(databricks_service, "execute_statement", refuse)
    notes = cc.sync("mix", None, {"base": "orders", "base_catalog": "crm"})
    assert len(notes) == 1 and "no write access" in notes[0]


def test_readers_of_without_table_is_empty(monkeypatch):
    def missing(sql, params=None):
        raise RuntimeError("TABLE_OR_VIEW_NOT_FOUND")
    monkeypatch.setattr(databricks_service, "query_rows", missing)
    assert cc.readers_of("geo") == []


def test_lineage_marks_other_catalog_inputs():
    here = gold_service.get_settings().databricks_catalog
    sql = f"SELECT 1 FROM `crm`.`silver`.`customers` AS j JOIN `{here}`.`silver`.`orders` AS b ON 1=1"
    assert lineage_service.silver_sources_in_sql(sql) == {"crm.customers", "orders"}
    assert lineage_service.gold_inputs({"base": "orders", "join": {"source": "customers", "catalog": "crm"}, "sql": sql}) \
        == {"orders", "crm.customers"}
