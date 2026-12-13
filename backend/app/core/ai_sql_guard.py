"""Checks AI-generated SQL before it is allowed to run.

Rules: exactly one read-only query (SELECT, WITH ... SELECT, UNION), no comments, only tables from the
allowed schemas of our catalog, no risky functions, and a LIMIT that is never above the maximum.
"""
import sqlglot
from sqlglot import exp
from sqlglot.errors import ParseError

DIALECT = "databricks"

# Anything that writes, changes or controls something is refused, wherever it appears in the query
WRITE_NODES = (
    exp.Insert, exp.Update, exp.Delete, exp.Merge, exp.Create, exp.Drop, exp.Alter,
    exp.Command, exp.Use, exp.Set, exp.Grant, exp.Copy, exp.TruncateTable, exp.Cache, exp.Uncache,
)
# Functions that read files, call out, read secrets or cost money are refused
BLOCKED_FUNCTIONS = {
    "read_files", "read_kafka", "read_kinesis", "read_pubsub", "read_pulsar", "read_state_metadata",
    "read_statestore", "http_request", "secret", "try_secret", "list_secrets", "reflect", "java_method",
    "try_reflect", "cloud_files_state", "event_log",
}


class UnsafeSQL(ValueError):
    """The SQL broke a safety rule. The message says which one."""


def _function_name(node: exp.Func) -> str:
    return (node.name if isinstance(node, exp.Anonymous) else node.sql_name()).lower()


def check_sql(sql: str, catalog: str, allowed_schemas: set[str], max_rows: int) -> str:
    """Returns the safe SQL to run (with its LIMIT enforced), or raises UnsafeSQL."""
    text = (sql or "").strip().rstrip(";").strip()
    if not text:
        raise UnsafeSQL("The SQL is empty.")
    if "--" in text or "/*" in text:
        raise UnsafeSQL("Comments are not allowed in the SQL.")
    if ";" in text:
        raise UnsafeSQL("Only one statement is allowed.")

    try:
        statements = [s for s in sqlglot.parse(text, read=DIALECT) if s is not None]
    except ParseError as exc:
        raise UnsafeSQL(f"The SQL could not be parsed: {str(exc).splitlines()[0]}") from exc
    if len(statements) != 1:
        raise UnsafeSQL("Only one statement is allowed.")
    tree = statements[0]

    if not isinstance(tree, exp.Query):
        raise UnsafeSQL("Only SELECT queries are allowed.")
    for node in tree.walk():
        if isinstance(node, WRITE_NODES):
            raise UnsafeSQL(f"'{node.key.upper()}' is not allowed. Only SELECT queries can run.")
        if isinstance(node, exp.Func) and _function_name(node) in BLOCKED_FUNCTIONS:
            raise UnsafeSQL(f"The function '{_function_name(node)}' is not allowed.")

    # Every table must be a CTE defined in this query, or catalog.<allowed schema>.table
    cte_names = {cte.alias_or_name.lower() for cte in tree.find_all(exp.CTE)}
    for table in tree.find_all(exp.Table):
        if not isinstance(table.this, exp.Identifier):
            raise UnsafeSQL("Table functions are not allowed. Query tables by name.")
        name, schema, cat = table.name.lower(), table.db.lower(), table.catalog.lower()
        if not schema and not cat and name in cte_names:
            continue
        if schema not in allowed_schemas:
            allowed = ", ".join(f"{catalog}.{s}" for s in sorted(allowed_schemas))
            raise UnsafeSQL(f"Table '{table.sql(dialect=DIALECT)}' is not allowed. Use only tables in: {allowed}.")
        if cat and cat != catalog.lower():
            raise UnsafeSQL(f"Only the '{catalog}' catalog is allowed.")
        if not cat:
            table.set("catalog", exp.to_identifier(catalog))  # schema.table -> catalog.schema.table

    # Enforce the row limit
    limit = tree.args.get("limit")
    current = int(limit.expression.name) if limit and limit.expression.is_int else None
    if current is None or current > max_rows:
        tree = tree.limit(max_rows)
    return tree.sql(dialect=DIALECT)