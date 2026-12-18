"""SQL Editor: read-only queries over every catalog the Databricks login can read, like the Databricks SQL editor.

Every query goes through the same parser-based check as the AI assistant (ai_sql_guard.parse_editor_query):
one SELECT (WITH, UNION, VALUES), nothing that writes, no table functions or risky functions. Comments are allowed
in the editor but left out of the SQL that runs. Results are capped (SQL_EDITOR_MAX_ROWS) and the warehouse stops
a query after SQL_EDITOR_TIMEOUT_SECONDS. Which catalogs can be read is decided by Unity Catalog permissions.

Saved queries live in <catalog>.metadata.saved_queries. History and open tabs stay in the browser.
"""
import math
import re
import time
from datetime import date, datetime, time as dtime, timedelta
from decimal import Decimal

import sqlglot
from databricks.sql.exc import Error as SqlError
from sqlglot.dialects.dialect import Dialect
from sqlglot.errors import ParseError, TokenError
from sqlglot.tokens import TokenType

from app.core.ai_sql_guard import DIALECT, UnsafeSQL, parse_editor_query
from app.core.config import get_settings
from app.services import databricks_service
from app.services.databricks_service import quote_identifier

MAX_SQL_CHARS = 50_000
MAX_STATEMENTS = 20
MAX_SAVED = 200
NAME_RE = re.compile(r"^[\w .()\-]{1,80}$")


# ---------- running a query ----------
def _cell(value):
    """Make one value JSON-safe the way a SQL editor shows it."""
    if value is None or isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else str(value)
    if isinstance(value, Decimal):
        return float(value) if value.is_finite() and abs(value) < Decimal(2) ** 53 else str(value)
    if isinstance(value, (datetime, date, dtime)):
        return value.isoformat()
    if isinstance(value, timedelta):
        return str(value)
    if isinstance(value, (bytes, bytearray, memoryview)):
        return "0x" + bytes(value)[:64].hex() + ("…" if len(value) > 64 else "")
    if hasattr(value, "tolist"):  # numpy arrays (ARRAY columns)
        return _cell(value.tolist())
    if isinstance(value, dict):
        return {str(k): _cell(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_cell(v) for v in value]
    return str(value)


def checked_sql(sql: str) -> tuple[str, int | None]:
    """The SQL that will run (checked, comments removed, LIMIT capped) and the LIMIT the user wrote, if any."""
    if len(sql or "") > MAX_SQL_CHARS:
        raise ValueError(f"The SQL is longer than {MAX_SQL_CHARS:,} characters.")
    s = get_settings()
    tree = parse_editor_query(sql, s.databricks_catalog)
    limit = tree.args.get("limit")
    written = int(limit.expression.name) if limit and limit.expression.is_int else None
    if written is None or written > s.sql_editor_max_rows:
        tree = tree.limit(s.sql_editor_max_rows + 1)  # one extra row tells us the result was cut
    return tree.sql(dialect=DIALECT, comments=False), written


def split(sql: str) -> list[dict]:
    """Split the editor text into statements at top-level semicolons (not ones inside strings or comments),
    like Run in the Databricks SQL editor. Every statement is checked before any of them runs, so one write
    anywhere stops the whole run. Comment-only pieces are skipped. Returns [{"sql", "line"}] in order."""
    text = sql or ""
    if len(text) > MAX_SQL_CHARS:
        raise ValueError(f"The SQL is longer than {MAX_SQL_CHARS:,} characters.")
    try:
        tokens = Dialect.get_or_raise(DIALECT).tokenize(text)
    except TokenError as exc:
        raise UnsafeSQL(f"The SQL could not be read: {str(exc).splitlines()[0]}") from exc
    pieces, start, first = [], 0, None
    for token in tokens:
        if token.token_type == TokenType.SEMICOLON:
            if first is not None:
                pieces.append((text[start:token.start].strip(), first.line))
            start, first = token.end + 1, None
        elif first is None:
            first = token
    if first is not None:
        pieces.append((text[start:].strip(), first.line))
    if not pieces:
        raise UnsafeSQL("The SQL is empty.")
    if len(pieces) > MAX_STATEMENTS:
        raise UnsafeSQL(f"Run at most {MAX_STATEMENTS} statements at a time ({len(pieces)} found).")
    for number, (piece, line) in enumerate(pieces, 1):
        try:
            checked_sql(piece)
        except ValueError as exc:
            if len(pieces) == 1:
                raise
            raise UnsafeSQL(f"Statement {number} (line {line}): {exc} Nothing was run.") from None
    return [{"sql": piece, "line": line} for piece, line in pieces]


def _sql_error(error: Exception) -> str:
    lines = [line for line in str(error).strip().splitlines() if line.strip()]
    text = " ".join(lines[:3]) if lines else type(error).__name__
    return text[:600]


def run(sql: str) -> dict:
    s = get_settings()
    statement, written = checked_sql(sql)
    started = time.monotonic()
    try:
        result = databricks_service.run_select(statement, s.sql_editor_timeout_seconds, s.sql_editor_max_rows + 1)
    except SqlError as error:
        message = _sql_error(error)
        if "timeout" in message.lower() or "cancel" in message.lower():
            message = f"The query took longer than {s.sql_editor_timeout_seconds}s and was stopped. {message}"
        raise ValueError(message) from None  # the editor reads "line N, pos M" from it to mark the line
    rows = result["rows"]
    truncated = len(rows) > s.sql_editor_max_rows
    rows = rows[: s.sql_editor_max_rows]
    return {
        "columns": result["columns"],
        "rows": [[_cell(v) for v in row] for row in rows],
        "row_count": len(rows),
        "truncated": truncated,
        "max_rows": s.sql_editor_max_rows,
        "user_limit": written,
        "elapsed_ms": int((time.monotonic() - started) * 1000),
    }


def format_sql(sql: str) -> str:
    """Pretty-print with the same parser the check uses. Comments are kept."""
    if len(sql or "") > MAX_SQL_CHARS:
        raise ValueError(f"The SQL is longer than {MAX_SQL_CHARS:,} characters.")
    try:
        statements = sqlglot.parse(sql, read=DIALECT)
    except ParseError as exc:
        raise UnsafeSQL(f"The SQL could not be parsed: {str(exc).splitlines()[0]}") from exc
    return ";\n\n".join(s.sql(dialect=DIALECT, pretty=True) for s in statements if s is not None)


# ---------- the catalog browser ----------
def _name(value: str, what: str) -> str:
    value = (value or "").strip()
    if not value or len(value) > 255 or any(ord(c) < 32 for c in value):
        raise ValueError(f"Invalid {what} name.")
    return value


def catalogs() -> list[str]:
    return databricks_service.list_catalogs()


def schemas(catalog: str) -> list[str]:
    return databricks_service.list_schemas(_name(catalog, "catalog"))


def tables(catalog: str, schema: str) -> list[dict]:
    client = databricks_service.get_workspace_client()
    found = client.tables.list(catalog_name=_name(catalog, "catalog"), schema_name=_name(schema, "schema"),
                               omit_columns=True, omit_properties=True)
    out = [{"name": t.name, "kind": "view" if t.table_type and "VIEW" in t.table_type.value else "table"}
           for t in found]
    return sorted(out, key=lambda t: t["name"])


def columns(catalog: str, schema: str, table: str) -> list[dict]:
    full = ".".join(_name(v, w) for v, w in ((catalog, "catalog"), (schema, "schema"), (table, "table")))
    info = databricks_service.get_workspace_client().tables.get(full)
    return [{"name": c.name, "type": (c.type_text or "").lower()} for c in (info.columns or [])]


# ---------- saved queries ----------
def saved_table() -> str:
    s = get_settings()
    return ".".join(quote_identifier(p) for p in (s.databricks_catalog, s.databricks_metadata_schema, "saved_queries"))


def _ensure_table() -> None:
    databricks_service.execute_statement(
        f"CREATE TABLE IF NOT EXISTS {saved_table()} "
        "(name STRING, sql_text STRING, created_at TIMESTAMP, updated_at TIMESTAMP)")


def _check_name(name: str) -> str:
    name = (name or "").strip()
    if not NAME_RE.match(name):
        raise ValueError("Query name: up to 80 letters, numbers, spaces and . - ( ) _")
    return name


def list_saved() -> list[dict]:
    _ensure_table()
    rows = databricks_service.query_rows(
        f"SELECT name, sql_text, updated_at FROM {saved_table()} ORDER BY lower(name)", max_rows=MAX_SAVED)
    return [{"name": r["name"], "sql": r["sql_text"], "updated_at": _cell(r["updated_at"])} for r in rows]


def save(name: str, sql: str) -> dict:
    """Saved queries may be drafts: they are checked only when they run."""
    name = _check_name(name)
    if not (sql or "").strip():
        raise ValueError("The query is empty.")
    if len(sql) > MAX_SQL_CHARS:
        raise ValueError(f"The SQL is longer than {MAX_SQL_CHARS:,} characters.")
    _ensure_table()
    existing = databricks_service.query_rows(f"SELECT COUNT(*) AS n FROM {saved_table()} WHERE name = :name",
                                             {"name": name})[0]["n"]
    if not existing and len(list_saved()) >= MAX_SAVED:
        raise ValueError(f"Up to {MAX_SAVED} queries can be saved. Delete one first.")
    databricks_service.execute_statement(
        f"""MERGE INTO {saved_table()} AS t USING (SELECT :name AS name) AS s ON t.name = s.name
            WHEN MATCHED THEN UPDATE SET sql_text = :sql, updated_at = current_timestamp()
            WHEN NOT MATCHED THEN INSERT (name, sql_text, created_at, updated_at)
              VALUES (:name, :sql, current_timestamp(), current_timestamp())""",
        {"name": name, "sql": sql},
    )
    return {"name": name, "sql": sql}


def delete_saved(name: str) -> dict:
    name = _check_name(name)
    _ensure_table()
    databricks_service.execute_statement(f"DELETE FROM {saved_table()} WHERE name = :name", {"name": name})
    return {"name": name, "deleted": True}
