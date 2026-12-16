import pytest

from app.services import api_shape as s

OPEN_METEO = {
    "latitude": 28.6, "longitude": 77.2, "timezone": "GMT",
    "hourly_units": {"time": "iso8601", "temperature_2m": "C"},
    "hourly": {"time": ["t1", "t2", "t3"], "temperature_2m": [20.1, 19.5, 18.9], "wind_speed_10m": [4, 5, 6]},
}
USGS = {
    "type": "FeatureCollection", "metadata": {"count": 2},
    "features": [{"id": "a", "properties": {"mag": 1.2, "place": "Here"}, "geometry": {"coordinates": [1, 2, 3]}},
                 {"id": "b", "properties": {"mag": 2.5, "place": "There"}}],
}


def test_finds_column_style_data():
    plan = s.guess_plan(OPEN_METEO)
    assert (plan["layout"], plan["path"]) == ("columns", "hourly")
    rows = s.apply_plan(OPEN_METEO, {**plan, "keep": ["latitude", "timezone"]})
    assert rows[0] == {"time": "t1", "temperature_2m": 20.1, "wind_speed_10m": 4, "latitude": 28.6, "timezone": "GMT"}
    assert len(rows) == 3


def test_finds_nested_record_list():
    plan = s.guess_plan(USGS)
    assert (plan["layout"], plan["path"]) == ("rows", "features")
    rows = s.apply_plan(USGS, plan)
    assert rows[0]["properties_mag"] == 1.2 and rows[0]["geometry_coordinates"] == "[1, 2, 3]"
    assert "geometry_coordinates" not in rows[1]


def test_plain_list_and_single_object():
    assert s.guess_plan([{"id": 1}, {"id": 2}])["path"] == ""
    assert s.apply_plan({"a": 1, "b": {"c": 2}}, s.guess_plan({"a": 1, "b": {"c": 2}})) == [{"a": 1, "b_c": 2}]
    with pytest.raises(ValueError):
        s.guess_plan([1, 2, 3])


def test_make_plan_from_the_form():
    assert s.make_plan(OPEN_METEO, "hourly")["layout"] == "columns"
    assert s.make_plan(USGS, "features", "rows")["path"] == "features"
    with pytest.raises(ValueError, match="not found"):
        s.make_plan(USGS, "results")


@pytest.mark.parametrize("plan, message", [
    ({"layout": "sql", "path": ""}, "layout"),
    ({"layout": "columns", "path": "hourly_units"}, "equal-length"),
    ({"layout": "rows", "path": "hourly.time"}, "list of objects"),
    ({"layout": "columns", "path": "hourly", "keep": ["hourly_units"]}, "single value"),
    ({"layout": "rows", "path": "nope"}, "not found"),
    ("not a dict", "JSON object"),
])
def test_bad_plans_from_the_ai_are_refused(plan, message):
    with pytest.raises(ValueError, match=message):
        s.check_plan(OPEN_METEO, plan)


def test_skeleton_shows_structure_not_all_data():
    big = {"items": [{"id": i, "name": f"n{i}"} for i in range(500)]}
    text = s.skeleton(big)
    assert "items: list of 500 (dict)" in text
    assert "n499" not in text and len(text.splitlines()) < 20


def test_to_csv_unions_columns():
    assert s.to_csv([{"a": 1}, {"b": 2}]).decode().splitlines() == ["a,b", "1,", ",2"]
