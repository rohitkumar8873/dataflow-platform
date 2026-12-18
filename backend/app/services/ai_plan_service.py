"""AI Pipeline Builder (Phase 14): one AI plan for a new file -> Silver rules, a Gold table and dashboard charts.

Phase 41: several files at once. Each source gets its own Silver rules, and the one Gold table starts from one
of them and may join the others (the same joins as the Gold page).

The plan is made from the uploaded file itself (column names, types and a few sample rows), before any table
exists. Every part is validated with the same pydantic models as the hand-made forms, columns the file doesn't
have are dropped, custom SQL is never taken from the AI, and nothing is saved here: the user edits the plan and
clicks Build, and the normal save endpoints check everything again against the real tables.
"""
import io
import json
import re

import pandas as pd
from pydantic import ValidationError

from app.schemas.dashboard import ChartSpec
from app.schemas.gold import MAX_JOINS, GoldConfigRequest
from app.schemas.silver import IDENTIFIER, SilverConfigRequest
from app.services import ai_config_service as ai

SAMPLE_ROWS = 20
MAX_VALUE_CHARS = 60
MAX_CHARTS = 4
MAX_INSTRUCTION_CHARS = 300
MAX_SOURCES = 8  # files are grouped into sources; at most this many sources in one plan
MULTI_MAX_TOKENS = 4000  # Silver rules for several sources need a longer answer
UNSAFE_CHARS = re.compile(r"[^0-9a-zA-Z_]+")
AUDIT_COLUMNS = ["_source_file", "_file_modified_at", "_ingested_at"]  # added by the Bronze pipeline


# ---------- Files: make every supported type something Auto Loader can read ----------
def clean_column(name: str) -> str:
    """Same rule as the Bronze pipeline: 'Unit Price ($)' -> 'unit_price'."""
    cleaned = UNSAFE_CHARS.sub("_", str(name).strip()).strip("_").lower()
    return cleaned or "column"


def to_landing_file(raw: bytes, filename: str, ext: str) -> tuple[bytes, str, str]:
    """Auto Loader reads csv, json (one array or object) and parquet, but not Excel or JSON Lines.

    Excel -> CSV (first sheet), JSON Lines -> one JSON array. Other files are returned unchanged.
    Returns (bytes, filename, extension).
    """
    stem = filename.rsplit(".", 1)[0] or "upload"
    if ext == "xlsx":
        frame = pd.read_excel(io.BytesIO(raw), engine="openpyxl")
        return frame.to_csv(index=False).encode("utf-8"), f"{stem}.csv", "csv"
    if ext == "json":
        text = raw.decode("utf-8")
        try:
            json.loads(text)
            return raw, filename, ext
        except json.JSONDecodeError:
            records = [json.loads(line) for line in text.splitlines() if line.strip()]
            return json.dumps(records).encode("utf-8"), filename, ext
    return raw, filename, ext


# ---------- What the Bronze and Silver tables will look like ----------
def bronze_columns(preview: dict) -> list[dict]:
    """Columns of the future Bronze table: cleaned file columns plus the audit columns."""
    columns = [{"name": clean_column(c["name"]), "type": c["type"]} for c in preview["columns"]]
    return columns + [{"name": name, "type": "audit"} for name in AUDIT_COLUMNS]


def silver_output_columns(bronze: list[str], silver: SilverConfigRequest) -> list[str]:
    """Columns the Silver table will have after drops, renames and derived columns."""
    rules = {r.name: r for r in silver.columns}
    out = []
    for name in bronze:
        rule = rules.get(name)
        if rule and rule.drop:
            continue
        out.append(rule.rename_to if rule and rule.rename_to else name)
    return out + [d.name for d in silver.derived_columns]


def sample_rows(preview: dict, limit: int = SAMPLE_ROWS) -> list[dict]:
    names = {c["name"]: clean_column(c["name"]) for c in preview["columns"]}
    return [{names.get(k, clean_column(k)): (None if v is None else str(v)[:MAX_VALUE_CHARS]) for k, v in row.items()}
            for row in preview["rows"][:limit]]


# ---------- The prompt ----------
PLAN_SYSTEM = """You are a careful data engineer. A user uploaded a new file. Plan its whole pipeline in ONE answer:
1. silver: cleaning rules that turn the raw Bronze table into a clean Silver table.
2. gold_name + gold: ONE useful business aggregation over the Silver table.
3. charts: 1-{max_charts} dashboard charts over that Gold table.
Reply with JSON only, no prose outside it:
{{"config": {{"silver": SILVER, "gold_name": "snake_case_name", "gold": GOLD, "charts": [CHART, ...]}}, "explanation": "2-4 short sentences"}}
Rules:
- Use only the listed columns. Columns starting with "_" are audit columns: never clean or group by them.
- silver: be practical and brief (at most 10 column rules, at most 4 expectations). Trim text, cast numbers/dates,
  set primary_keys to the ID column(s) if there is a clear one. Expectation conditions are Spark SQL boolean expressions
  that use the column names AFTER renames. Do not set custom_sql.
- gold: base must be "{base}". Do not set join or custom_sql. group_by: 1-2 descriptive columns, measures: 1-4
  aggregations with snake_case names. Use Silver column names (after renames).
- charts: table must be the gold_name. dimension must be one of gold.group_by, metric must be one of the measure names.
  Use type "kpi" (no dimension) for one headline total, "bar" for comparing categories, "line" only for dates.
{goal}
JSON schemas: SILVER = {silver_schema}
GOLD = {gold_schema}
CHART = {chart_schema}"""


def _system(source_name: str, instruction: str | None) -> str:
    goal = f'- The user\'s goal (follow it if the columns allow): "{instruction}"' if instruction else ""
    return PLAN_SYSTEM.format(
        max_charts=MAX_CHARTS, base=source_name, goal=goal,
        silver_schema=json.dumps(SilverConfigRequest.model_json_schema()),
        gold_schema=json.dumps(GoldConfigRequest.model_json_schema()),
        chart_schema=json.dumps(ChartSpec.model_json_schema()))


def _user(source_name: str, columns: list[dict], rows: list[dict]) -> str:
    listed = ", ".join(f"{c['name']} ({c['type']})" for c in columns)
    sample = "\n".join(json.dumps(r, default=str) for r in rows)
    return f"Source: {source_name}\nColumns: {listed}\nSample rows (one JSON object per line):\n{sample}"


MULTI_SYSTEM = """You are a careful data engineer. A user uploaded {count} new files at once, one source each:
{names}. Plan their whole pipeline in ONE answer:
1. silver: cleaning rules for EACH source, turning its raw Bronze table into a clean Silver table.
2. gold_name + gold: ONE useful business table. It starts from one source and may join the others.
3. charts: 1-{max_charts} dashboard charts over that Gold table.
Reply with JSON only, no prose outside it:
{{"config": {{"silver": {{"SOURCE": SILVER, ...}}, "gold_name": "snake_case_name", "gold": GOLD, "charts": [CHART, ...]}}, "explanation": "2-4 short sentences"}}
Rules:
- Use only the listed columns of each source. Columns starting with "_" are audit columns: never clean or group by them.
- silver: one entry per source name. Be practical and brief (at most 8 column rules and 3 expectations per source).
  Trim text, cast numbers/dates, set primary_keys to the ID column(s) if there is a clear one. Do not rename or drop
  the ID columns that link the sources. Expectation conditions are Spark SQL boolean expressions that use the
  column names AFTER renames. Do not set custom_sql.
- gold: base must be one of the source names. joins (at most {max_joins}, only when the goal needs another source's
  columns): each has "source" (another source, never the base), "left_key" (a column of the base when left_table
  is 0, or of the n-th join when left_table is n), "right_key" (a column of the joined source) and "how": "left".
  Join on ID columns whose sample values match. Do not set catalog, base_catalog, join (singular) or custom_sql.
  group_by: 1-2 descriptive columns, measures: 1-4 aggregations with snake_case names. Use Silver column names
  (after renames). Every group_by and measure column must belong to the base or to a source in joins: to measure
  another source's column, join that source (or make it the base). When a column name is in several joined tables,
  the base table's is used, then the joins in order.
- charts: table must be the gold_name. dimension must be one of gold.group_by, metric must be one of the measure names.
  Use type "kpi" (no dimension) for one headline total, "bar" for comparing categories, "line" only for dates.
{goal}
JSON schemas: SILVER = {silver_schema}
GOLD = {gold_schema}
CHART = {chart_schema}"""


def _multi_system(names: list[str], instruction: str | None) -> str:
    goal = f'- The user\'s goal (follow it if the columns allow): "{instruction}"' if instruction else ""
    return MULTI_SYSTEM.format(
        count=len(names), names=", ".join(names), max_charts=MAX_CHARTS, max_joins=MAX_JOINS, goal=goal,
        silver_schema=json.dumps(SilverConfigRequest.model_json_schema()),
        gold_schema=json.dumps(GoldConfigRequest.model_json_schema()),
        chart_schema=json.dumps(ChartSpec.model_json_schema()))


# ---------- Checking one answer ----------
def _gold_name(value, source_name: str) -> str:
    """Always starts with the (new) source name, so a plan can never overwrite another Gold table or dashboard."""
    name = clean_column(value) if isinstance(value, str) else ""
    if not re.fullmatch(IDENTIFIER, name):
        name = "summary"
    if not name.startswith(f"{source_name}_"):
        name = f"{source_name}_{name}"
    return name[:100]


def _charts(raw_charts, gold_name: str, gold: GoldConfigRequest) -> list[dict]:
    """Keep the AI's charts that fit the Gold table; add a sensible one if none fit."""
    dims, metrics = set(gold.group_by), {m.name for m in gold.measures}
    charts = []
    for raw in raw_charts if isinstance(raw_charts, list) else []:
        if not isinstance(raw, dict) or len(charts) >= MAX_CHARTS:
            continue
        try:
            chart = ChartSpec.model_validate({**raw, "table": gold_name})
        except ValidationError:
            continue
        if chart.metric in metrics and (chart.dimension is None or chart.dimension in dims):
            charts.append(chart.model_dump(mode="json"))
    if not charts:  # fallback: the first measure, by the first group-by column (or as a KPI)
        first = gold.measures[0].name
        dim = gold.group_by[0] if gold.group_by else None
        chart = ChartSpec(title=f"{first} by {dim}" if dim else first, type="bar" if dim else "kpi",
                          table=gold_name, dimension=dim, metric=first, sort="value_desc" if dim else "dimension")
        charts.append(chart.model_dump(mode="json"))
    return charts


def _check_silver(raw, bronze: list[str]) -> tuple[SilverConfigRequest, list[str]]:
    """One source's Silver rules from the AI: unknown columns and custom SQL dropped. Returns (rules, output columns)."""
    known = set(bronze) - set(AUDIT_COLUMNS)
    silver_raw = dict(raw) if isinstance(raw, dict) else {}
    silver_raw.pop("custom_sql", None)  # never from the AI
    silver_raw["columns"] = [c for c in silver_raw.get("columns", []) if isinstance(c, dict) and c.get("name") in known]
    silver_raw["primary_keys"] = [k for k in silver_raw.get("primary_keys", []) if isinstance(k, str)]
    silver = SilverConfigRequest.model_validate(silver_raw)
    silver_out = silver_output_columns(bronze, silver)
    silver.primary_keys = [k for k in silver.primary_keys if k in silver_out]
    return silver, silver_out


def _measures(gold_raw: dict, ordered: list[str], usable: set[str], keys: list[str], lenient: bool) -> list[dict]:
    """The AI's measures whose column the Gold table can read.

    When none is left: the first answer is refused with the reason and the usable columns, so the retry can fix it.
    On the retry (lenient) the plan falls back to counting rows, which always works and can be edited.
    """
    raw = [m for m in gold_raw.get("measures", []) if isinstance(m, dict)]
    kept = [m for m in raw if m.get("column") in usable]
    if kept:
        return kept
    if not lenient:
        unknown = ", ".join(str(m.get("column")) for m in raw) or "none given"
        raise ValueError(
            f"no Gold measure uses a column the Gold table can read (measure columns: {unknown}). Use only these "
            f"Silver column names (after renames, from the base and the joined sources): {', '.join(sorted(usable))}")
    column = next((k for k in keys if k in usable), None) or next(c for c in ordered if c in usable)
    name = "row_count" if "row_count" not in gold_raw.get("group_by", []) else "rows_total"
    return [{"name": name, "func": "count", "column": column}]


def check_plan(answer: dict, source_name: str, bronze: list[str], lenient: bool = False) -> dict:
    """Validate one AI answer. Drops unknown columns; raises ValueError when the plan can't be used."""
    plan = answer.get("config", answer)
    if not isinstance(plan, dict):
        raise ValueError("config was not an object")  # noqa: TRY004 - ValueError triggers the retry
    silver, silver_out = _check_silver(plan.get("silver"), bronze)
    usable = set(silver_out) - set(AUDIT_COLUMNS)
    gold_raw = dict(plan.get("gold") or {})
    gold_raw.update(base=source_name, join=None)
    gold_raw.pop("custom_sql", None)  # never from the AI
    gold_raw["group_by"] = [c for c in gold_raw.get("group_by", []) if c in usable]
    gold_raw["measures"] = _measures(gold_raw, silver_out, usable, silver.primary_keys, lenient)
    gold = GoldConfigRequest.model_validate(gold_raw)

    gold_name = _gold_name(plan.get("gold_name"), source_name)
    return {"silver": silver.model_dump(mode="json"), "gold_name": gold_name, "gold": gold.model_dump(mode="json"),
            "charts": _charts(plan.get("charts"), gold_name, gold)}


def _check_joins(raw_joins, base: str, outputs: dict[str, list[str]]) -> list[dict]:
    """The AI's joins between the new sources. Any join that can't work makes the whole answer invalid (retry)."""
    if not isinstance(raw_joins, list):
        raw_joins = [raw_joins] if isinstance(raw_joins, dict) else []
    if len(raw_joins) > MAX_JOINS:
        raise ValueError(f"at most {MAX_JOINS} joins")
    tables, joins = [base], []
    for number, j in enumerate(raw_joins, start=1):
        if not isinstance(j, dict):
            raise ValueError(f"join {number} is not an object")  # noqa: TRY004 - ValueError triggers the retry
        source, left_table = j.get("source"), j.get("left_table", 0)
        if source not in outputs or source in tables:
            raise ValueError(f"join {number}: source must be another of the new sources, used once")
        if not isinstance(left_table, int) or not 0 <= left_table < number:
            raise ValueError(f"join {number}: left_table must be 0 (the base) or an earlier join")
        if j.get("left_key") not in outputs[tables[left_table]]:
            raise ValueError(f"join {number}: left_key is not a Silver column of {tables[left_table]}")
        if j.get("right_key") not in outputs[source]:
            raise ValueError(f"join {number}: right_key is not a Silver column of {source}")
        joins.append({"source": source, "left_key": j["left_key"], "right_key": j["right_key"],
                      "how": j.get("how") if j.get("how") in ("left", "inner") else "left",
                      "left_table": left_table, "ignore_case": bool(j.get("ignore_case", False))})
        tables.append(source)
    return joins


def check_multi_plan(answer: dict, bronze_by_source: dict[str, list[str]], lenient: bool = False) -> dict:
    """Validate one AI answer for several sources. Same trims as check_plan, plus the joins between them."""
    plan = answer.get("config", answer)
    if not isinstance(plan, dict):
        raise ValueError("config was not an object")  # noqa: TRY004 - ValueError triggers the retry
    silver_raw = plan.get("silver") if isinstance(plan.get("silver"), dict) else {}
    silvers, outputs = {}, {}
    for name, bronze in bronze_by_source.items():
        silvers[name], out = _check_silver(silver_raw.get(name), bronze)
        outputs[name] = [c for c in out if c not in AUDIT_COLUMNS]

    gold_raw = dict(plan.get("gold") or {})
    base = gold_raw.get("base")
    if base not in bronze_by_source:
        raise ValueError(f"gold.base must be one of: {', '.join(bronze_by_source)}")
    joins = _check_joins(gold_raw.get("joins") or gold_raw.get("join"), base, outputs)
    usable = set(outputs[base]).union(*(outputs[j["source"]] for j in joins))
    gold_raw.update(base=base, base_catalog=None, join=None, joins=joins)
    gold_raw.pop("custom_sql", None)  # never from the AI
    gold_raw["group_by"] = [c for c in gold_raw.get("group_by", []) if c in usable]
    ordered = [c for name in [base, *(j["source"] for j in joins)] for c in outputs[name]]
    gold_raw["measures"] = _measures(gold_raw, ordered, usable, silvers[base].primary_keys, lenient)
    gold = GoldConfigRequest.model_validate(gold_raw)

    gold_name = _gold_name(plan.get("gold_name"), base)
    extra = [{"source_name": name, "bronze_columns": bronze, "silver": silvers[name].model_dump(mode="json")}
             for name, bronze in bronze_by_source.items() if name != base]
    return {"source_name": base, "bronze_columns": bronze_by_source[base],
            "silver": silvers[base].model_dump(mode="json"), "extra_sources": extra, "gold_name": gold_name,
            "gold": gold.model_dump(mode="json"), "charts": _charts(plan.get("charts"), gold_name, gold)}


def _ask(system: str, user: str, check, **chat_options) -> tuple[dict, dict]:
    """Ask once, and once more with the error when the answer is invalid. Returns (checked plan, raw answer)."""
    reply = ai._chat(system, user, **chat_options)
    for attempt in range(2):
        try:
            answer = ai.extract_json(reply)
            return check(answer, attempt == 1), answer  # the retry may fall back to a row count
        except ValueError as error:  # json errors and pydantic ValidationError are both ValueErrors
            if attempt == 1:
                raise ValueError(
                    f"The AI's plan wasn't valid ({ai._first_line(error)}). Try again, or build the layers by hand."
                ) from None
            reply = ai._chat(system, f"{user}\n\nYour previous answer was invalid: {ai._first_line(error)}\n"
                                     "Answer again with valid JSON only.", **chat_options)
    raise AssertionError("unreachable")


# ---------- The plan ----------
def make_plan(source_name: str, preview: dict, instruction: str | None = None) -> dict:
    """Ask the model once (and once more if the answer is invalid) for the whole pipeline plan."""
    instruction = (instruction or "").strip()[:MAX_INSTRUCTION_CHARS] or None
    columns = bronze_columns(preview)
    bronze = [c["name"] for c in columns]
    system = _system(source_name, instruction)
    user = _user(source_name, [c for c in columns if c["type"] != "audit"], sample_rows(preview))

    plan, answer = _ask(system, user, lambda a, lenient: check_plan(a, source_name, bronze, lenient))
    return {"source_name": source_name, "bronze_columns": bronze, **plan, "extra_sources": [],
            "explanation": str(answer.get("explanation", ""))[:1000]}


def make_multi_plan(previews: dict[str, dict], instruction: str | None = None) -> dict:
    """One plan for several new sources ({source name: preview}). One source is the same as make_plan."""
    if len(previews) == 1:
        [(name, preview)] = previews.items()
        return make_plan(name, preview, instruction)
    if len(previews) > MAX_SOURCES:
        raise ValueError(f"One plan can cover at most {MAX_SOURCES} sources. Build the rest in another plan.")
    instruction = (instruction or "").strip()[:MAX_INSTRUCTION_CHARS] or None
    rows = max(5, SAMPLE_ROWS * 2 // len(previews))  # keep the prompt about the size of two files
    bronze_by_source, parts = {}, []
    for name, preview in previews.items():
        columns = bronze_columns(preview)
        bronze_by_source[name] = [c["name"] for c in columns]
        parts.append(_user(name, [c for c in columns if c["type"] != "audit"], sample_rows(preview, rows)))
    system = _multi_system(list(previews), instruction)
    plan, answer = _ask(system, "\n\n".join(parts), lambda a, lenient: check_multi_plan(a, bronze_by_source, lenient),
                        max_tokens=MULTI_MAX_TOKENS)
    return {**plan, "explanation": str(answer.get("explanation", ""))[:1000]}
