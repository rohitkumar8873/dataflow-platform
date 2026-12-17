"""Gold with several joins, each from any catalog, keys from the base table or an earlier join."""
import pytest

from app.schemas.gold import GoldConfigRequest
from app.services import cross_catalog_service as cc
from app.services import gold_service, lineage_service
from app.services.gold_service import compile_config, joins_of, local_sources

JOINS = [
    {"source": "customers", "left_key": "customer_id", "right_key": "customer_id"},  # this catalog
    {"source": "customers", "catalog": "crm", "left_key": "customer_id", "right_key": "customer_id", "how": "inner"},
    {"source": "regions", "catalog": "ERP", "left_table": 1, "left_key": "city", "right_key": "city"},
]


def gold(**overrides) -> GoldConfigRequest:
    spec = {"base": "orders", "group_by": ["region", "segment"],
            "measures": [{"name": "revenue", "func": "sum", "column": "total_amount"}], "joins": JOINS}
    return GoldConfigRequest(**{**spec, **overrides})


def test_three_joins_over_three_catalogs(fake_silver):
    out = compile_config(gold())
    sql = out["sql"]
    assert "LEFT JOIN `dataflow`.`silver`.`customers` AS j1 ON b.`customer_id` = j1.`customer_id`" in sql
    assert "INNER JOIN `crm`.`silver`.`customers` AS j2 ON b.`customer_id` = j2.`customer_id`" in sql
    assert "LEFT JOIN `erp`.`silver`.`regions` AS j3 ON j1.`city` = j3.`city`" in sql  # key from the 1st join
    assert "GROUP BY j3.`region`, j2.`segment`" in sql
    assert [j["catalog"] for j in out["joins"]] == [None, "crm", "erp"]


def test_join_rules():
    with pytest.raises(ValueError, match="used once"):
        gold(joins=[JOINS[0], JOINS[0]])
    with pytest.raises(ValueError, match="earlier join"):
        gold(joins=[{**JOINS[0], "left_table": 1}])
    with pytest.raises(ValueError):
        gold(joins=[{"source": f"t{i}", "left_key": "a", "right_key": "b"} for i in range(6)])


def test_key_must_be_in_the_chosen_table(fake_silver):
    with pytest.raises(ValueError, match="'city' is not in Silver orders"):
        compile_config(gold(joins=[JOINS[0], {**JOINS[2], "left_table": 0}]))


def test_old_single_join_still_works(fake_silver):
    out = compile_config(gold(joins=[], join=JOINS[0], group_by=["city"]))
    assert len(out["joins"]) == 1 and out["join"] is None and "AS j1" in out["sql"]
    old = {"base": "orders", "join": {"source": "customers", "catalog": "crm"}}
    assert joins_of(old) == [{"source": "customers", "catalog": "crm"}]


def test_readers_see_every_join():
    config = gold().model_dump()
    config["joins"][2]["catalog"] = "erp"
    assert local_sources(config) == {"orders", "customers"}
    assert cc.external_inputs(config) == {("crm", "customers"), ("erp", "regions")}
    assert lineage_service.gold_inputs(config) == {"orders", "customers", "crm.customers", "erp.regions"}


def test_silver_list_shows_tables_not_built_yet(monkeypatch):
    from app.services import silver_service
    monkeypatch.setattr(silver_service, "list_configs", lambda: [{"source_name": "orders"}, {"source_name": "ghost"}])

    def columns(name, catalog=None):
        if name == "ghost":
            raise ValueError("Silver table for 'ghost' doesn't exist yet.")
        return {"order_id": "int"}
    monkeypatch.setattr(gold_service, "silver_columns", columns)
    tables = gold_service.silver_tables()
    assert tables[0] == {"name": "orders", "catalog": None, "built": True, "columns": [{"name": "order_id", "type": "int"}]}
    assert tables[1]["name"] == "ghost" and tables[1]["built"] is False and tables[1]["columns"] == []


def test_join_can_ignore_case_and_spaces(fake_silver):
    joins = [JOINS[0], {**JOINS[2], "catalog": "erp", "ignore_case": True}]
    sql = compile_config(gold(joins=joins, group_by=["region"]))["sql"]
    assert "ON lower(trim(CAST(j1.`city` AS STRING))) = lower(trim(CAST(j2.`city` AS STRING)))" in sql
    assert "ON b.`customer_id` = j1.`customer_id`" in sql  # other joins stay exact
