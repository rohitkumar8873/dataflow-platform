from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.silver import ColumnName

ChartType = Literal["bar", "line", "pie", "table", "kpi"]
ChartAgg = Literal["sum", "avg", "min", "max", "count"]
ChartSort = Literal["dimension", "value_desc", "value_asc"]


class ChartSpec(BaseModel):
    title: str = Field(..., min_length=1, max_length=80)
    type: ChartType = "bar"
    table: ColumnName  # a Gold table name, e.g. sales_by_city
    dimension: ColumnName | None = None  # x-axis / slice / row label
    metric: ColumnName  # the number column
    agg: ChartAgg = "sum"
    sort: ChartSort = "dimension"
    limit: int = Field(20, ge=1, le=100)

    @model_validator(mode="after")
    def check_dimension(self):
        if self.type == "kpi":
            self.dimension = None  # a KPI is one number for the whole table
        elif self.dimension is None:
            raise ValueError(f"A {self.type} chart needs a dimension column.")
        if self.dimension == self.metric:
            raise ValueError("Dimension and metric must be different columns.")
        return self


class DashboardRequest(BaseModel):
    charts: list[ChartSpec] = Field(..., min_length=1, max_length=12)