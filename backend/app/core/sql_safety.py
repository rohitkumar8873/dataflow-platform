import re

# Expressions used in rules must be simple expressions over columns:
# no statements, no subqueries, no comments.
FORBIDDEN_SQL = re.compile(
    r"\b(select|insert|update|delete|merge|drop|alter|create|grant|revoke|truncate|call|exec|execute|use)\b"
    r"|;|--|/\*",
    re.IGNORECASE,
)


def validate_condition(condition: str) -> str:
    cleaned = condition.strip()
    if not cleaned:
        raise ValueError("Condition is empty.")
    if FORBIDDEN_SQL.search(cleaned):
        raise ValueError(
            "Condition must be a simple expression such as 'quantity > 0' "
            "(no statements, subqueries, semicolons or comments)."
        )
    return cleaned