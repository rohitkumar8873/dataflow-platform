import re
import time

import sqlglot
from sqlglot import exp

from databricks.sdk.service.serving import ChatMessage, ChatMessageRole
from databricks.sql.exc import Error as SqlError

from app.core.ai_sql_guard import check_sql
from app.core.config import get_settings
from app.services import dashboard_service, databricks_service, gold_service

CONTEXT_TTL_SECONDS = 300  # table list is cached for 5 minutes (fewer warehouse calls)
_context_cache: dict[str, dict] = {}  # workspace key -> {"at": time, "text": table list}


# ---------- What the model is allowed to see: Silver + Gold tables and their columns ----------
def schema_context() -> str:
    cache = _context_cache.setdefault(databricks_service.workspace_key(), {"at": 0.0, "text": ""})
    if time.time() - cache["at"] < CONTEXT_TTL_SECONDS and cache["text"]:
        return cache["text"]

    s = get_settings()
    # Gold tables are pre-aggregated: tell the model each table's grain (its group-by columns)
    grain = {g["gold_name"]: g["config"].get("group_by", []) for g in gold_service.list_configs()}
    layers = [
        (s.databricks_silver_schema, [t for t in gold_service.silver_tables() if t.get("built", True)]),
        (s.databricks_gold_schema, dashboard_service.gold_tables()),
    ]
    lines = []
    for schema, tables in layers:
        for t in tables:
            cols = ", ".join(f"{c['name']} {c['type']}" for c in t["columns"] if not c["name"].startswith("_"))
            line = f"{s.databricks_catalog}.{schema}.{t['name']}({cols})"
            if schema == s.databricks_gold_schema and grain.get(t["name"]):
                line += f"  [one row per: {', '.join(grain[t['name']])}]"
            lines.append(line)
    if not lines:
        raise ValueError("No Silver or Gold tables exist yet, so there is nothing to ask about.")

    cache.update(at=time.time(), text="\n".join(lines))
    return cache["text"]


# ---------- "Ask about this table": one table only ----------
def table_name(line: str) -> str:
    return line.split("(", 1)[0].strip()


def scoped_context(table: str) -> str:
    for line in schema_context().splitlines():
        if table_name(line).lower() == table.strip().lower():
            return line
    raise ValueError(f"{table} is not one of the Silver or Gold tables the assistant can see. Pick one from the list.")


def tables_read(sql: str) -> set[str]:
    """Every real table the SQL reads (CTE names have no schema, so they're skipped)."""
    return {
        ".".join(part for part in (t.catalog, t.db, t.name) if part).lower()
        for t in sqlglot.parse_one(sql, read="databricks").find_all(exp.Table)
        if t.db
    }


def check_scope(sql: str, table: str) -> None:
    """Every real table the SQL reads must be the chosen one."""
    others = tables_read(sql) - {table.strip().lower()}
    if others:
        raise ValueError(f"The query reads {', '.join(sorted(others))}, but you asked about {table} only.")


# ---------- Ask the model for one SQL query ----------
SYSTEM_PROMPT = """You are a SQL assistant for a Databricks lakehouse.
Write ONE Databricks SQL SELECT query that answers the user's question, using ONLY these tables and columns:

{tables}

Rules:
- Return only the SQL. No explanation, no markdown, no comments.
- Always use fully qualified table names exactly as listed above.
- Read-only: SELECT (or WITH ... SELECT) only.
- Prefer Gold tables when they already contain the answer.
- Gold tables are pre-aggregated at the grain shown in [one row per: ...]. If the answer needs fewer
  columns than that grain, aggregate the number columns again, and NEVER put a number column in GROUP BY.
  Example: for t(a, b, m) [one row per: a, b], "top a by m" is: SELECT a, SUM(m) AS m FROM t GROUP BY a ORDER BY m DESC
- Compare text case-insensitively, e.g. upper(status) = 'CANCELLED'.
- Add ORDER BY when the question implies ranking, and LIMIT {max_rows} or less.
- If the user asks to change, delete, create or load data, return exactly: CANNOT_ANSWER
- If the question cannot be answered from these tables, return exactly: CANNOT_ANSWER"""


def _strip_fences(text: str) -> str:
    """Models sometimes wrap SQL in ```sql ... ``` even when told not to."""
    match = re.search(r"```(?:sql)?\s*(.*?)```", text, re.S | re.I)
    return (match.group(1) if match else text).strip()


def generate_sql(question: str, table: str | None = None, context: str | None = None) -> str:
    s = get_settings()
    tables = context or (scoped_context(table) if table else schema_context())
    prompt = SYSTEM_PROMPT.format(tables=tables, max_rows=s.ai_max_rows)
    if table and not context:
        prompt += f"\n- The user chose ONE table: use only {table_name(tables)}. If the question needs any other table, return exactly: CANNOT_ANSWER"
    response = databricks_service.get_workspace_client().serving_endpoints.query(
        name=s.ai_model_endpoint,
        messages=[
            ChatMessage(role=ChatMessageRole.SYSTEM, content=prompt),
            ChatMessage(role=ChatMessageRole.USER, content=question),
        ],
        max_tokens=600,
        temperature=0,
    )
    sql = _strip_fences(response.choices[0].message.content or "")
    if not sql or "CANNOT_ANSWER" in sql.upper():
        raise ValueError("The assistant can't answer that from the Silver and Gold tables. Try rephrasing.")
    return sql


# ---------- Question -> SQL -> safety check -> run (read-only, time-limited, row-limited) ----------
def ask(question: str, table: str | None = None) -> dict:
    s = get_settings()
    generated = generate_sql(question, table) if table else generate_sql(question)
    safe_sql = check_sql(
        generated,
        catalog=s.databricks_catalog,
        allowed_schemas={s.databricks_silver_schema, s.databricks_gold_schema},
        max_rows=s.ai_max_rows,
    )  # raises UnsafeSQL (a ValueError -> HTTP 400) if any rule is broken
    if table:
        check_scope(safe_sql, table)  # only the chosen table may be read
    try:
        result = databricks_service.run_query_with_timeout(safe_sql, s.ai_query_timeout_seconds, s.ai_max_rows)
    except SqlError as exc:
        first_line = str(exc).splitlines()[0][:300]
        raise ValueError(f"The query failed or took longer than {s.ai_query_timeout_seconds}s: {first_line}") from exc
    return {"question": question, "table": table, "generated_sql": generated, "sql": safe_sql, **result}


# ---------- Public questions from the showcase website: only the Gold tables the owner picked ----------
def ask_gold(question: str, gold_names: list[str], max_rows: int) -> dict:
    """Like ask(), but the model sees and the SQL may read only the listed Gold tables."""
    s = get_settings()
    allowed = {f"{s.databricks_catalog}.{s.databricks_gold_schema}.{n}".lower() for n in gold_names}
    lines = [line for line in schema_context().splitlines() if table_name(line).lower() in allowed]
    if not lines:
        raise ValueError("None of the shared tables is built yet.")
    generated = generate_sql(question, context="\n".join(lines))
    safe_sql = check_sql(generated, catalog=s.databricks_catalog, allowed_schemas={s.databricks_gold_schema},
                         max_rows=max_rows)
    others = tables_read(safe_sql) - allowed
    if others:
        raise ValueError("That question needs data that isn't shared here.")
    try:
        result = databricks_service.run_query_with_timeout(safe_sql, s.ai_query_timeout_seconds, max_rows)
    except SqlError as exc:
        raise ValueError(f"The query failed or took longer than {s.ai_query_timeout_seconds}s.") from exc
    return {"sql": safe_sql, **result}
