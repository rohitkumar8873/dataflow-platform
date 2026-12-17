from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.sql_safety import validate_condition
from app.schemas.silver import ColumnName

CatalogName = Annotated[str, Field(pattern=r"^[A-Za-z0-9_]+$", max_length=100)]  # same rule as the catalog header

# Allow-lists: the UI shows these as dropdowns; nothing else is accepted
AggFunc = Literal["sum", "count", "count_distinct", "avg", "min", "max"]
JoinType = Literal["left", "inner"]
MAX_JOINS = 5


class Measure(BaseModel):
    name: ColumnName  # output column name, e.g. revenue
    func: AggFunc
    column: ColumnName  # Silver column to aggregate, e.g. total_amount


class JoinSpec(BaseModel):
    source: ColumnName  # another Silver source, e.g. customers
    catalog: CatalogName | None = None  # its catalog when it is not the one DataFlow works in
    left_key: ColumnName  # column in the table chosen by left_table
    right_key: ColumnName  # column in the joined table
    how: JoinType = "left"
    left_table: int = Field(0, ge=0, le=MAX_JOINS)  # where left_key is: 0 = base table, n = the n-th join
    ignore_case: bool = False  # text keys: compare lower(trim(...)), so "MUMBAI " matches "Mumbai"


class GoldConfigRequest(BaseModel):
    base: ColumnName  # Silver source the Gold table starts from
    base_catalog: CatalogName | None = None  # its catalog when it is not the one DataFlow works in
    join: JoinSpec | None = None  # older configs: one join. New ones use joins.
    joins: list[JoinSpec] = Field(default_factory=list, max_length=MAX_JOINS)
    group_by: list[ColumnName] = Field(default_factory=list, max_length=10)
    measures: list[Measure] = Field(default_factory=list, max_length=20)
    filter: str | None = Field(None, max_length=500)
    custom_sql: str | None = Field(None, max_length=5000)  # replaces the form SQL when given

    @field_validator("filter")
    @classmethod
    def check_filter(cls, value: str | None) -> str | None:
        return validate_condition(value) if value and value.strip() else None

    @model_validator(mode="after")
    def check_names(self):
        if self.custom_sql is not None and not self.custom_sql.strip():
            self.custom_sql = None
        if not self.custom_sql and not self.measures:
            raise ValueError("Add at least one measure, or write a custom SQL query.")
        if self.base_catalog:
            self.base_catalog = self.base_catalog.lower()
        if self.join and not self.joins:  # one old-style join becomes the first of the list
            self.joins = [self.join]
        self.join = None
        seen = {(self.base, self.base_catalog)}
        for number, j in enumerate(self.joins, start=1):
            if j.catalog:
                j.catalog = j.catalog.lower()
            if (j.source, j.catalog) in seen:
                raise ValueError(f"Join {number}: each table can be used once (base table included).")
            seen.add((j.source, j.catalog))
            if j.left_table >= number:
                raise ValueError(f"Join {number}: its key must come from the base table or an earlier join.")
        if len(set(self.group_by)) != len(self.group_by):
            raise ValueError("A group-by column is listed twice.")
        names = [m.name for m in self.measures]
        if len(set(names)) != len(names):
            raise ValueError("Two measures have the same name.")
        clash = sorted(set(names) & set(self.group_by))
        if clash:
            raise ValueError(f"Measure name(s) already used as group-by columns: {', '.join(clash)}.")
        return self