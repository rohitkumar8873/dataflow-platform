"""Checks SQL before it is allowed to run: AI-generated questions and user-written custom SQL steps.

Rules: exactly one read-only query (SELECT, WITH ... SELECT, UNION), no comments, only tables from the
allowed schemas of our catalog (or named local tables such as `source`), and no risky functions.
AI queries also get a LIMIT that is never above the maximum; SQL saved into the pipeline does not.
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


def parse_select(sql: str, catalog: str, allowed_schemas: set[str], local_tables: set[str] | frozenset[str] = frozenset()) -> exp.Query:
    """Parses and checks one read-only query. Returns its tree (tables fully qualified), or raises UnsafeSQL."""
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

    # Every table must be a CTE of this query, a named local table, or catalog.<allowed schema>.table
    cte_names = {cte.alias_or_name.lower() for cte in tree.find_all(exp.CTE)}
    local = {t.lower() for t in local_tables}
    for table in tree.find_all(exp.Table):
        if not isinstance(table.this, exp.Identifier):
            raise UnsafeSQL("Table functions are not allowed. Query tables by name.")
        name, schema, cat = table.name.lower(), table.db.lower(), table.catalog.lower()
        if not schema and not cat and (name in cte_names or name in local):
            continue
        if schema not in allowed_schemas:
            shown = table.sql(dialect=DIALECT)
            if allowed_schemas:
                allowed = ", ".join(f"{catalog}.{s}" for s in sorted(allowed_schemas))
                raise UnsafeSQL(f"Table '{shown}' is not allowed. Use only tables in: {allowed}.")
            raise UnsafeSQL(f"Table '{shown}' is not allowed. Read only from: {', '.join(sorted(local))}.")
        if cat and cat != catalog.lower():
            raise UnsafeSQL(f"Only the '{catalog}' catalog is allowed.")
        if not cat:
            table.set("catalog", exp.to_identifier(catalog))  # schema.table -> catalog.schema.table
    return tree


def check_sql(sql: str, catalog: str, allowed_schemas: set[str], max_rows: int) -> str:
    """For AI questions: returns the safe SQL to run (with its LIMIT enforced), or raises UnsafeSQL."""
    tree = parse_select(sql, catalog, allowed_schemas)
    limit = tree.args.get("limit")
    current = int(limit.expression.name) if limit and limit.expression.is_int else None
    if current is None or current > max_rows:
        tree = tree.limit(max_rows)
    return tree.sql(dialect=DIALECT)


def parse_editor_query(sql: str, default_catalog: str) -> exp.Query:
    """For the SQL Editor: one read-only query over ANY catalog the login can read. Comments are allowed
    (they are left out of the SQL that runs). Two-part names (schema.table) mean the project's catalog."""
    text = (sql or "").strip()
    try:
        statements = [s for s in sqlglot.parse(text, read=DIALECT) if s is not None]
    except ParseError as exc:
        raise UnsafeSQL(f"The SQL could not be parsed: {str(exc).splitlines()[0]}") from exc
    if not statements:
        raise UnsafeSQL("The SQL is empty.")
    if len(statements) != 1:
        raise UnsafeSQL("Run one statement at a time: select the one you want and press Run.")
    tree = statements[0]
    if not isinstance(tree, exp.Query):
        raise UnsafeSQL("The SQL Editor is read-only: only SELECT queries (WITH, UNION, VALUES too) can run.")
    for node in tree.walk():
        if isinstance(node, WRITE_NODES):
            raise UnsafeSQL(f"'{node.key.upper()}' is not allowed. The SQL Editor is read-only.")
        if isinstance(node, exp.Func) and _function_name(node) in BLOCKED_FUNCTIONS:
            raise UnsafeSQL(f"The function '{_function_name(node)}' is not allowed.")
    cte_names = {cte.alias_or_name.lower() for cte in tree.find_all(exp.CTE)}
    for table in tree.find_all(exp.Table):
        if not isinstance(table.this, exp.Identifier):
            raise UnsafeSQL("Table functions are not allowed. Query tables by name.")
        if not table.db:
            if table.name.lower() in cte_names:
                continue
            raise UnsafeSQL(f"Write the table as catalog.schema.table (or schema.table for the "
                            f"'{default_catalog}' catalog): '{table.name}' alone is ambiguous.")
        if not table.catalog:
            table.set("catalog", exp.to_identifier(default_catalog))
    return tree


def check_custom_sql(sql: str, catalog: str, allowed_schemas: set[str], local_tables: set[str] | frozenset[str] = frozenset()) -> str:
    """For SQL saved into the pipeline: the same safety rules, but no LIMIT (it builds whole tables)."""
    return parse_select(sql, catalog, allowed_schemas, local_tables).sql(dialect=DIALECT)


def rename_local_table(sql: str, old: str, new: str) -> str:
    """Points a checked query's local table (e.g. `source`) at another name, keeping `AS source` for column refs."""
    tree = sqlglot.parse_one(sql, read=DIALECT)
    if old.lower() in {cte.alias_or_name.lower() for cte in tree.find_all(exp.CTE)}:
        return tree.sql(dialect=DIALECT)
    for table in tree.find_all(exp.Table):
        if not table.db and not table.catalog and table.name.lower() == old.lower():
            if not table.alias:
                table.set("alias", exp.TableAlias(this=exp.to_identifier(old)))
            table.set("this", exp.to_identifier(new))
    return tree.sql(dialect=DIALECT)


def spark_template(sql: str, local: str = "source") -> str:
    """'SELECT * FROM source' -> 'SELECT * FROM {source} AS source' for spark.sql(template, source=df)."""
    marker = "dataflow_local_table_marker"
    renamed = rename_local_table(sql, local, marker)
    return renamed.replace("{", "{{").replace("}", "}}").replace(marker, "{" + local + "}")
