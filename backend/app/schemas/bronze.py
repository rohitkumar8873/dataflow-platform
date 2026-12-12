from pydantic import BaseModel, Field

IDENTIFIER = r"^[A-Za-z_][A-Za-z0-9_]*$"


class RegisterBronzeSourceRequest(BaseModel):
    source_name: str = Field(..., min_length=1, max_length=100, pattern=IDENTIFIER)
    reader_options: dict[str, str] = Field(default_factory=dict)


class SetEnabledRequest(BaseModel):
    enabled: bool


class RunPipelineRequest(BaseModel):
    full_refresh: bool = False