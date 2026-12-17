"""AI fix for a failing Silver quality check.

The AI looks at the check, the column types, the current rules for the columns it uses and a few failing rows,
then proposes a change: a new condition, a different action, cast or date-format rules for those columns, or a
new derived column (e.g. timestamp_millis(...) for times sent as milliseconds). It may also say the data really
is bad and the check should stay.

The AI only proposes. Every part is validated with the same pydantic models as a hand-made rule, it may only
touch columns that exist and never custom SQL, and the changed rules are dry-run on the real table to count the
failing rows before and after. Nothing is saved here: the page saves the returned config with the normal Silver
save, after the user has looked at it.
"""
import json

from app.schemas.silver import ColumnRule, DerivedColumn, Expectation, SilverConfigRequest
from app.services import ai_config_service as ai
from app.services import databricks_service, silver_service
from app.services.databricks_service import quote_identifier

SAMPLE_ROWS = 8
MAX_VALUE_CHARS = 60
CONFIG_FIELDS = ("primary_keys", "columns", "derived_columns", "row_filter", "custom_sql", "expectations")

SYSTEM = """You are a careful data engineer. A data quality check on a Silver table fails. Find out why and propose the smallest fix.
Reply with JSON only, no prose outside it:
{{"verdict": "fix" or "data_is_bad",
  "condition": "the new Spark SQL boolean condition for the check (same as now if it is right)",
  "action": "warn" | "drop" | "quarantine",
  "column_rules": [ColumnRule objects, only for columns that need a different cleaning rule],
  "derived_columns": [{{"name": "new_column", "expression": "Spark SQL expression"}}, only if a new column helps],
  "explanation": "2-4 short sentences for a non-expert: why it fails and what the fix does"}}
Rules:
- Common causes: the wrong type (text compared with a date, a time sent as epoch milliseconds such as 1797466102570,
  numbers stored as strings), a date format the cast does not know, or a condition that is simply too strict.
- Epoch milliseconds: add a derived column with timestamp_millis(cast(col AS bigint)) and check that column,
  or compare the number itself. Epoch seconds: timestamp_seconds.
- A condition is a plain expression over the columns of the Silver row (use renamed names where a column is renamed).
  No SELECT, no subqueries, no semicolons, no comments.
- If the rows really are bad (the check is right), answer verdict "data_is_bad", keep the condition, and say what is wrong with the data.
- ColumnRule schema: {column_schema}"""


def _config_from_saved(saved: dict) -> SilverConfigRequest:
    compiled = saved.get("config") or {}
    return SilverConfigRequest.model_validate({k: compiled.get(k) for k in CONFIG_FIELDS if compiled.get(k) is not None})


def _short(rows: list[dict]) -> list[dict]:
    return [{k: (None if v is None else str(v)[:MAX_VALUE_CHARS]) for k, v in r.items() if not k.startswith("_")}
            for r in rows]


def _failing_rows(source: str, config: SilverConfigRequest, condition: str) -> list[dict]:
    compiled = silver_service.compile_config(source, config)
    base = silver_service.build_sql(source, compiled)
    out = "custom" if compiled.get("custom_sql") else "final"
    try:
        rows = databricks_service.query_rows(
            f"{base}\nSELECT * FROM {out} WHERE NOT coalesce(({condition}), false) LIMIT {SAMPLE_ROWS}")
    except Exception as exc:  # noqa: BLE001 - the AI still gets the check and the types
        return [{"note": f"failing rows could not be read: {str(exc).splitlines()[0][:200]}"}]
    return _short(rows)


def _failing_count(preview: dict, name: str) -> int | None:
    return next((e["failing_rows"] for e in preview["expectations"] if e["name"] == name), None)


def _apply(config: SilverConfigRequest, check: str, data: dict, known: set[str]) -> SilverConfigRequest:
    """The current config with the AI's change, validated. Raises ValueError when the change is not allowed."""
    current = next(e for e in config.expectations if e.name == check)
    new_check = Expectation(name=check, condition=str(data.get("condition") or current.condition),
                            action=data.get("action") or current.action)

    rules = {r.name: r for r in config.columns}
    for raw in data.get("column_rules") or []:
        rule = ColumnRule.model_validate(raw)
        if rule.name not in known:
            raise ValueError(f"column_rules: '{rule.name}' is not a column of the Bronze table")
        if rule.drop:
            raise ValueError(f"column_rules: a fix may not drop '{rule.name}'")
        rules[rule.name] = rule

    derived = list(config.derived_columns)
    have = {d.name for d in derived}
    for raw in data.get("derived_columns") or []:
        column = DerivedColumn.model_validate(raw)
        if column.name in have:
            derived = [column if d.name == column.name else d for d in derived]
        else:
            derived.append(column)
            have.add(column.name)

    return SilverConfigRequest(
        primary_keys=config.primary_keys,
        columns=list(rules.values()),
        derived_columns=derived,
        row_filter=config.row_filter,
        custom_sql=config.custom_sql,
        expectations=[new_check if e.name == check else e for e in config.expectations],
    )


def _changes(before: SilverConfigRequest, after: SilverConfigRequest) -> list[dict]:
    old = {r.name: r.model_dump(exclude_defaults=True) for r in before.columns}
    out = [{"kind": "column", "name": r.name, "before": old.get(r.name), "after": r.model_dump(exclude_defaults=True)}
           for r in after.columns if old.get(r.name) != r.model_dump(exclude_defaults=True)]
    old_derived = {d.name: d.expression for d in before.derived_columns}
    out += [{"kind": "derived", "name": d.name, "before": old_derived.get(d.name), "after": d.expression}
            for d in after.derived_columns if old_derived.get(d.name) != d.expression]
    return out


def suggest_fix(source_name: str, check: str) -> dict:
    source = source_name.lower()
    quote_identifier(source)
    info = silver_service.get_source(source)
    if not info["saved"]:
        raise ValueError(f"'{source}' has no saved Silver rules.")
    config = _config_from_saved(info["saved"])
    current = next((e for e in config.expectations if e.name == check), None)
    if current is None:
        raise ValueError(f"'{source}' has no check named '{check}'. It may have been renamed on the Silver page.")

    types = {c["name"]: c["type"] for c in info["bronze_columns"]}
    known = set(types)
    before_preview = silver_service.preview(source, config)
    prompt = (
        f"Table: {silver_service.silver_table(source)}\n"
        f"Failing check: {json.dumps(current.model_dump())}\n"
        f"Rows failing in a dry run: {_failing_count(before_preview, check)} of {before_preview['final_rows']}\n"
        f"Bronze column types: {json.dumps({k: v for k, v in types.items() if not k.startswith('_')})}\n"
        f"Current column rules: {json.dumps([r.model_dump(exclude_defaults=True) for r in config.columns])}\n"
        f"Current derived columns: {json.dumps([d.model_dump() for d in config.derived_columns])}\n"
        "Failing rows (one JSON object per line):\n"
        + "\n".join(json.dumps(r, default=str) for r in _failing_rows(source, config, current.condition))
    )
    system = SYSTEM.format(column_schema=json.dumps(ColumnRule.model_json_schema()))

    reply = ai._chat(system, prompt)
    for attempt in range(2):
        try:
            data = ai.extract_json(reply)
            verdict = "data_is_bad" if data.get("verdict") == "data_is_bad" else "fix"
            fixed = config if verdict == "data_is_bad" else _apply(config, check, data, known)
            after_preview = before_preview if verdict == "data_is_bad" else silver_service.preview(source, fixed)
            break
        except ValueError as error:  # bad JSON, a rule pydantic rejects, or SQL that fails in the dry run
            if attempt == 1:
                raise ValueError(
                    f"The AI's fix didn't work ({ai._first_line(error)}). Try again, or edit the check on the Silver page."
                ) from None
            reply = ai._chat(system, f"{prompt}\n\nYour previous answer did not work: {ai._first_line(error)}\n"
                                     "Answer again with valid JSON only.")

    new_check = next(e for e in fixed.expectations if e.name == check)
    return {
        "source_name": source,
        "check": check,
        "verdict": verdict,
        "explanation": str(data.get("explanation", ""))[:1000],
        "before": {**current.model_dump(), "failing_rows": _failing_count(before_preview, check)},
        "after": {**new_check.model_dump(), "failing_rows": _failing_count(after_preview, check)},
        "rows_checked": after_preview["final_rows"],
        "changes": _changes(config, fixed),
        "config": fixed.model_dump(mode="json"),
    }
