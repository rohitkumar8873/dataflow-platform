import re
from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.sql_safety import validate_condition

IDENTIFIER = r"^[A-Za-z_][A-Za-z0-9_]*$"
DATE_FORMAT = re.compile(r"^[yMdHhmsSa/\-:. T]{1,30}$")  # e.g. yyyy-MM-dd, dd/MM/yyyy

ColumnName = Annotated[str, Field(pattern=IDENTIFIER, max_length=100)]
Literal200 = Annotated[str, Field(max_length=200)]
CastType = Literal["string", "int", "bigint", "double", "decimal(18,2)", "date", "timestamp", "boolean"]
CaseType = Literal["upper", "lower"]
ActionType = Literal["warn", "drop", "quarantine"]


class ColumnRule(BaseModel):
    name: ColumnName
    trim: bool = False
    case: CaseType | None = None
    value_map: dict[Literal200, Literal200] = Field(default_factory=dict, max_length=50)
    cast: CastType | None = None
    date_formats: list[str] = Field(default_factory=list, max_length=5)
    fill_null: Literal200 | None = None
    rename_to: ColumnName | None = None
    drop: bool = False

    @field_validator("date_formats")
    @classmethod
    def check_formats(cls, formats: list[str]) -> list[str]:
        for fmt in formats:
            if not DATE_FORMAT.fullmatch(fmt):
                raise ValueError(f"Invalid date format '{fmt}'. Use patterns like yyyy-MM-dd or dd/MM/yyyy.")
        return formats

    @model_validator(mode="after")
    def check_combinations(self):
        if self.date_formats and self.cast not in ("date", "timestamp"):
            raise ValueError(f"Column '{self.name}': date_formats only apply when cast is date or timestamp.")
        if self.name == "_ingested_at" and (self.drop or self.rename_to):
            raise ValueError("_ingested_at is needed for deduplication and can't be dropped or renamed.")
        return self


class DerivedColumn(BaseModel):
    name: ColumnName
    expression: str = Field(..., min_length=1, max_length=1000)

    @field_validator("expression")
    @classmethod
    def check_expression(cls, expression: str) -> str:
        return validate_condition(expression)


class Expectation(BaseModel):
    name: ColumnName
    condition: str = Field(..., min_length=1, max_length=500)
    action: ActionType = "warn"

    @field_validator("condition")
    @classmethod
    def check_condition(cls, condition: str) -> str:
        return validate_condition(condition)


class SilverConfigRequest(BaseModel):
    primary_keys: list[ColumnName] = Field(default_factory=list, max_length=5)
    columns: list[ColumnRule] = Field(default_factory=list, max_length=100)
    derived_columns: list[DerivedColumn] = Field(default_factory=list, max_length=50)
    row_filter: str | None = Field(None, max_length=500)
    custom_sql: str | None = Field(None, max_length=5000)  # SELECT ... FROM source (checked by the service)
    expectations: list[Expectation] = Field(default_factory=list, max_length=50)

    @field_validator("row_filter")
    @classmethod
    def check_filter(cls, row_filter: str | None) -> str | None:
        return validate_condition(row_filter) if row_filter and row_filter.strip() else None

    @field_validator("custom_sql")
    @classmethod
    def blank_sql_is_none(cls, sql: str | None) -> str | None:
        return sql.strip() if sql and sql.strip() else None
