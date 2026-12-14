from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.sql_safety import validate_condition
from app.schemas.silver import ColumnName

# Allow-lists: the UI shows these as dropdowns; nothing else is accepted
AggFunc = Literal["sum", "count", "count_distinct", "avg", "min", "max"]
JoinType = Literal["left", "inner"]


class Measure(BaseModel):
    name: ColumnName  # output column name, e.g. revenue
    func: AggFunc
    column: ColumnName  # Silver column to aggregate, e.g. total_amount


class JoinSpec(BaseModel):
    source: ColumnName  # another Silver source, e.g. customers
    left_key: ColumnName  # column in the base table
    right_key: ColumnName  # column in the joined table
    how: JoinType = "left"


class GoldConfigRequest(BaseModel):
    base: ColumnName  # Silver source the Gold table starts from
    join: JoinSpec | None = None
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
        if self.join and self.join.source == self.base:
            raise ValueError("Join a different source than the base.")
        if len(set(self.group_by)) != len(self.group_by):
            raise ValueError("A group-by column is listed twice.")
        names = [m.name for m in self.measures]
        if len(set(names)) != len(names):
            raise ValueError("Two measures have the same name.")
        clash = sorted(set(names) & set(self.group_by))
        if clash:
            raise ValueError(f"Measure name(s) already used as group-by columns: {', '.join(clash)}.")
        return self