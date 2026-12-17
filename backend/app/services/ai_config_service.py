"""AI-suggested Silver and Gold configs.

The AI only suggests. A suggestion is validated with the same pydantic models as a hand-made config, rules for
unknown columns are dropped, custom SQL is never taken from the AI, and nothing is saved: the user reviews it in
the form, dry-runs it and saves it. The model sees column names and a small sample, never whole tables or secrets.
"""
import json
import re

from databricks.sdk.service.serving import ChatMessage, ChatMessageRole

from app.core.config import get_settings
from app.schemas.gold import GoldConfigRequest
from app.schemas.silver import SilverConfigRequest
from app.services import databricks_service as dbx
from app.services.bronze_service import bronze_config_table
from app.services.setup_service import metadata_table

SAMPLE_ROWS = 20
MAX_VALUE_CHARS = 60


# ---------- Which table, and a small sample of it ----------
def _qualified(target: str, schema: str) -> str:
    parts = [p.strip("`") for p in target.split(".")]
    if len(parts) == 1:
        parts = [get_settings().databricks_catalog, schema, parts[0]]
    return ".".join(dbx.quote_identifier(p) for p in parts)


def _target_table(config_table: str, source_name: str, schema: str) -> str:
    rows = dbx.query_rows(
        f"SELECT target_table FROM {config_table} WHERE source_name = :name LIMIT 1", {"name": source_name})
    if not rows:
        raise ValueError(f"No source named '{source_name}' in this catalog.")
    return _qualified(rows[0]["target_table"], schema)


def _sample(table: str) -> tuple[list[str], list[dict]]:
    rows = dbx.query_rows(f"SELECT * FROM {table} LIMIT {SAMPLE_ROWS}")
    if not rows:
        raise ValueError(f"{table} has no rows yet. Run the pipeline first, then ask for a suggestion.")
    columns = list(rows[0].keys())
    short = [{k: (None if v is None else str(v)[:MAX_VALUE_CHARS]) for k, v in row.items()} for row in rows]
    return columns, short


def bronze_sample(source_name: str) -> tuple[str, list[str], list[dict]]:
    s = get_settings()
    table = _target_table(bronze_config_table(), source_name, s.databricks_bronze_schema)
    return (table, *_sample(table))


def silver_sample(source_name: str) -> tuple[str, list[str], list[dict]]:
    s = get_settings()
    config = metadata_table(s.databricks_silver_config_table)
    table = _target_table(config, source_name, s.databricks_silver_schema)
    return (table, *_sample(table))


# ---------- Talking to the model ----------
def _chat(system: str, user: str, max_tokens: int = 2000) -> str:
    response = dbx.get_workspace_client().serving_endpoints.query(
        name=get_settings().ai_model_endpoint,
        messages=[ChatMessage(role=ChatMessageRole.SYSTEM, content=system),
                  ChatMessage(role=ChatMessageRole.USER, content=user)],
        max_tokens=max_tokens,
        temperature=0.0,
    )
    return response.choices[0].message.content or ""


def extract_json(text: str) -> dict:
    """The first {...} object in the reply (models sometimes add ``` fences or a sentence)."""
    text = re.sub(r"```(?:json)?", "", text or "")
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("the reply contained no JSON object")
    data = json.loads(text[start:end + 1])
    if not isinstance(data, dict):
        raise ValueError("the reply was not a JSON object")
    return data


def _first_line(error: Exception) -> str:
    lines = str(error).strip().splitlines()
    return " ".join(lines[:3])[:300] if lines else type(error).__name__


def _suggest(model_cls, system: str, user: str, fix) -> tuple:
    """Ask, validate with the real pydantic model; on an invalid reply ask once more with the error."""
    reply = _chat(system, user)
    for attempt in range(2):
        try:
            data = extract_json(reply)
            config = model_cls.model_validate(fix(dict(data.get("config", data))))
            return config, str(data.get("explanation", ""))[:1000]
        except ValueError as error:  # json errors and pydantic ValidationError are both ValueErrors
            if attempt == 1:
                raise ValueError(
                    f"The AI's suggestion wasn't valid ({_first_line(error)}). Try again, or fill in the form yourself."
                ) from None
            reply = _chat(system, f"{user}\n\nYour previous answer was invalid: {_first_line(error)}\n"
                                  "Answer again with valid JSON only.")
    raise AssertionError("unreachable")


def _prompt_data(table: str, columns: list[str], rows: list[dict]) -> str:
    sample = "\n".join(json.dumps(r, default=str) for r in rows)
    return f"Table: {table}\nColumns: {', '.join(columns)}\nSample rows (one JSON object per line):\n{sample}"


# ---------- The SQL the pipeline would run for a config (built by our compiler, not by the AI) ----------
def compiled_sql_silver(source_name: str, config: SilverConfigRequest) -> str:
    from app.services import silver_service  # local import: only needed here
    return silver_service.build_sql(source_name, silver_service.compile_config(source_name, config))


def compiled_sql_gold(config: GoldConfigRequest) -> str:
    from app.services import gold_service  # local import: only needed here
    return gold_service.compile_config(config)["sql"]


def _safe_sql(build) -> str:
    try:
        return build()
    except Exception as error:  # noqa: BLE001 - the suggestion is still useful without its SQL
        return f"-- SQL not available: {_first_line(error)}"


# ---------- Silver ----------
SILVER_SYSTEM = """You are a careful data engineer. Suggest cleaning rules that turn a raw Bronze table into a clean Silver table.
Reply with JSON only, no prose outside it: {{"config": CONFIG, "explanation": "2-4 short sentences"}}
where CONFIG is an object matching the JSON schema below.
Rules:
- Use only the listed columns. Ignore columns whose name starts with "_" (audit columns).
- Be practical: trim text, cast numbers/dates to proper types, normalise case only where it helps, fill_null only when a default is obvious.
- Set primary_keys to the ID column(s) if there is a clear one.
- Add expectations (data quality checks) for keys and important columns. Conditions are Spark SQL boolean expressions.
- Do not set custom_sql.
JSON schema:
{schema}"""


def suggest_silver(source_name: str) -> dict:
    table, columns, rows = bronze_sample(source_name)
    known = set(columns)

    def fix(config: dict) -> dict:
        config.pop("custom_sql", None)  # never from the AI
        config["columns"] = [c for c in config.get("columns", []) if isinstance(c, dict) and c.get("name") in known]
        config["primary_keys"] = [k for k in config.get("primary_keys", []) if k in known]
        return config

    system = SILVER_SYSTEM.format(schema=json.dumps(SilverConfigRequest.model_json_schema()))
    config, explanation = _suggest(SilverConfigRequest, system, _prompt_data(table, columns, rows), fix)
    return {"source_name": source_name, "table": table, "config": config.model_dump(mode="json"), "explanation": explanation,
            "sql": _safe_sql(lambda: compiled_sql_silver(source_name, config))}


# ---------- Gold ----------
GOLD_SYSTEM = """You are a careful analytics engineer. Suggest ONE useful business aggregation (a Gold table) over a clean Silver table.
Reply with JSON only, no prose outside it: {{"config": CONFIG, "explanation": "2-4 short sentences"}}
where CONFIG is an object matching the JSON schema below.
Rules:
- base must be "{base}". Do not set join or custom_sql.
- group_by: 1-3 descriptive (dimension) columns. measures: 1-5 aggregations of numeric or ID columns, with clear snake_case names.
- Use only the listed columns.
JSON schema:
{schema}"""


def suggest_gold(source_name: str) -> dict:
    table, columns, rows = silver_sample(source_name)
    known = set(columns)

    def fix(config: dict) -> dict:
        config.update(base=source_name, join=None)
        config.pop("custom_sql", None)  # never from the AI
        config["group_by"] = [c for c in config.get("group_by", []) if c in known]
        config["measures"] = [m for m in config.get("measures", []) if isinstance(m, dict) and m.get("column") in known]
        return config

    system = GOLD_SYSTEM.format(base=source_name, schema=json.dumps(GoldConfigRequest.model_json_schema()))
    config, explanation = _suggest(GoldConfigRequest, system, _prompt_data(table, columns, rows), fix)
    return {"source_name": source_name, "table": table, "config": config.model_dump(mode="json"), "explanation": explanation,
            "sql": _safe_sql(lambda: compiled_sql_gold(config))}
