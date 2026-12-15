import pytest

from app.services import ai_service as ai

LINES = "cat.silver.company_data(company_id int, city string)\ncat.gold.by_city(city string, n bigint)  [one row per: city]"


@pytest.fixture(autouse=True)
def fake_context(monkeypatch):
    monkeypatch.setattr(ai, "schema_context", lambda: LINES)


def test_scoped_context_returns_only_that_table():
    assert ai.scoped_context("CAT.SILVER.company_data") == LINES.splitlines()[0]


def test_unknown_table_is_a_clear_error():
    with pytest.raises(ValueError, match="Pick one from the list"):
        ai.scoped_context("cat.silver.nope")


def test_scope_allows_the_chosen_table_and_ctes():
    ai.check_scope("WITH x AS (SELECT city FROM cat.silver.company_data) SELECT city, count(*) FROM x GROUP BY city",
                   "cat.silver.company_data")


def test_scope_rejects_another_table():
    sql = "SELECT a.city FROM cat.silver.company_data a JOIN cat.gold.by_city b ON a.city = b.city"
    with pytest.raises(ValueError, match="cat.gold.by_city"):
        ai.check_scope(sql, "cat.silver.company_data")


def test_scope_rejects_a_subquery_on_another_table():
    with pytest.raises(ValueError):
        ai.check_scope("SELECT * FROM cat.silver.company_data WHERE city IN (SELECT city FROM cat.gold.by_city)",
                       "cat.silver.company_data")


def test_table_name_from_a_context_line():
    assert ai.table_name(LINES.splitlines()[1]) == "cat.gold.by_city"
