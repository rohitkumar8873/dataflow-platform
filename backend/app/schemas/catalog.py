from pydantic import BaseModel, Field, field_validator

# Same rule as quote_identifier(): letters, digits, underscore; cannot start with a digit
IDENTIFIER_PATTERN = r"^[A-Za-z_][A-Za-z0-9_]*$"


class CreateObjectRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, pattern=IDENTIFIER_PATTERN, examples=["sales_sandbox"])
    comment: str | None = Field(None, max_length=255, examples=["Sandbox for sales experiments"])

    @field_validator("name")
    @classmethod
    def lowercase_name(cls, value: str) -> str:
        # Unity Catalog stores names in lowercase; normalise early to avoid surprises
        return value.lower()


class CreateCatalogRequest(CreateObjectRequest):
    setup: bool = True  # also create DataFlow's schemas, volume, tables and pipeline in it
    pass


class CreateSchemaRequest(CreateObjectRequest):
    pass