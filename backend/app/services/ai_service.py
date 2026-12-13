import re
import time

from databricks.sdk.service.serving import ChatMessage, ChatMessageRole

from app.core.config import get_settings
from app.services import dashboard_service, databricks_service, gold_service

CONTEXT_TTL_SECONDS = 300  # table list is cached for 5 minutes (fewer warehouse calls)
_context_cache: dict = {"at": 0.0, "text": ""}


# ---------- What the model is allowed to see: Silver + Gold tables and their columns ----------
def schema_context() -> str:
    if time.time() - _context_cache["at"] < CONTEXT_TTL_SECONDS and _context_cache["text"]:
        return _context_cache["text"]

    s = get_settings()
    layers = [
        (s.databricks_silver_schema, gold_service.silver_tables()),
        (s.databricks_gold_schema, dashboard_service.gold_tables()),
    ]
    lines = []
    for schema, tables in layers:
        for t in tables:
            cols = ", ".join(f"{c['name']} {c['type']}" for c in t["columns"] if not c["name"].startswith("_"))
            lines.append(f"{s.databricks_catalog}.{schema}.{t['name']}({cols})")
    if not lines:
        raise ValueError("No Silver or Gold tables exist yet, so there is nothing to ask about.")

    _context_cache.update(at=time.time(), text="\n".join(lines))
    return _context_cache["text"]


# ---------- Ask the model for one SQL query ----------
SYSTEM_PROMPT = """You are a SQL assistant for a Databricks lakehouse.
Write ONE Databricks SQL SELECT query that answers the user's question, using ONLY these tables and columns:

{tables}

Rules:
- Return only the SQL. No explanation, no markdown, no comments.
- Always use fully qualified table names exactly as listed above.
- Read-only: SELECT (or WITH ... SELECT) only.
- Prefer Gold tables when they already contain the answer.
- Add ORDER BY when the question implies ranking, and LIMIT {max_rows} or less.
- If the question cannot be answered from these tables, return exactly: CANNOT_ANSWER"""


def _strip_fences(text: str) -> str:
    """Models sometimes wrap SQL in ```sql ... ``` even when told not to."""
    match = re.search(r"```(?:sql)?\s*(.*?)```", text, re.S | re.I)
    return (match.group(1) if match else text).strip()


def generate_sql(question: str) -> str:
    s = get_settings()
    prompt = SYSTEM_PROMPT.format(tables=schema_context(), max_rows=s.ai_max_rows)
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