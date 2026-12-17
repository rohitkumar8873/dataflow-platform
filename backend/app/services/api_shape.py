"""Turn any JSON API response into table rows.

Pure Python, no Databricks or network calls, so the same code runs in the backend and in the Databricks
notebook (the notebook gets a copy of this file). The AI may *suggest* a plan; a plan is only data
(a layout name and paths) and is checked here before it is applied. No AI-written code ever runs.

Two layouts:
  rows     a list of objects, e.g. {"data": {"items": [{"id": 1}, {"id": 2}]}}           path = "data.items"
  columns  parallel lists, e.g. Open-Meteo {"hourly": {"time": [...], "temperature_2m": [...]}}  path = "hourly"
"""
import csv
import io
import json
import re

MAX_ROWS = 100_000
SAMPLE_ITEMS = 2        # list items shown to the AI per list
MAX_SKELETON_LINES = 120
LAYOUTS = ("rows", "columns")


# ---------- small helpers ----------
def column_name(text: str) -> str:
    return re.sub(r"_+", "_", re.sub(r"[^0-9a-z_]", "_", str(text).lower())).strip("_") or "col"


def is_scalar(value) -> bool:
    return value is None or isinstance(value, (str, int, float, bool))


def walk(node, path: str):
    for part in [p for p in (path or "").split(".") if p]:
        if isinstance(node, dict) and part in node:
            node = node[part]
        elif isinstance(node, list) and part.isdigit() and int(part) < len(node):
            node = node[int(part)]
        else:
            raise ValueError(f'"{part}" was not found in the API response.')
    return node


def flatten(record: dict, prefix: str = "") -> dict:
    out = {}
    for key, value in record.items():
        if isinstance(value, dict) and value:
            out.update(flatten(value, f"{prefix}{key}_"))
            continue
        out[column_name(f"{prefix}{key}")] = json.dumps(value) if isinstance(value, (list, dict)) else value
    return out


# ---------- finding where the records are ----------
def _column_group(node) -> int:
    """Row count if node is a dict of 2+ equal-length lists of scalars (Open-Meteo style), else 0."""
    if not isinstance(node, dict):
        return 0
    lengths = {len(v) for v in node.values() if isinstance(v, list) and v and all(is_scalar(x) for x in v)}
    lists = sum(1 for v in node.values() if isinstance(v, list) and v and all(is_scalar(x) for x in v))
    return lengths.pop() if lists >= 2 and len(lengths) == 1 else 0


def candidates(payload, max_depth: int = 6) -> list[dict]:
    """Every place that could hold the records, biggest first."""
    found = []

    def visit(node, path, depth):
        if depth > max_depth:
            return
        if isinstance(node, list):
            if node and all(isinstance(x, dict) for x in node):
                found.append({"layout": "rows", "path": path, "rows": len(node)})
                visit(node[0], f"{path}.0" if path else "0", depth + 1)
            return
        if isinstance(node, dict):
            count = _column_group(node)
            if count:
                found.append({"layout": "columns", "path": path, "rows": count})
            for key, value in node.items():
                if isinstance(value, (dict, list)) and "." not in str(key):
                    visit(value, f"{path}.{key}" if path else str(key), depth + 1)

    visit(payload, "", 0)
    found.sort(key=lambda c: (-c["rows"], c["path"].count("."), c["layout"] != "rows"))
    return found


def guess_plan(payload) -> dict:
    """The rule-based answer: the biggest record list or column group; else the whole response as one row."""
    found = [c for c in candidates(payload) if ".0" not in f".{c['path']}" or c["layout"] == "rows"]
    if found:
        best = found[0]
        return {"layout": best["layout"], "path": best["path"], "keep": [], "explanation": "Picked the largest list of records."}
    if isinstance(payload, dict):
        return {"layout": "rows", "path": "", "keep": [], "explanation": "No list found, so the whole response is one row."}
    raise ValueError("The API response has no records DataFlow can turn into a table.")


# ---------- what the AI is shown: structure and a few values, never the whole response ----------
def skeleton(payload) -> str:
    lines = []

    def short(value):
        text = json.dumps(value, default=str)
        return text if len(text) <= 40 else text[:37] + "..."

    def visit(node, path, depth):
        if len(lines) >= MAX_SKELETON_LINES or depth > 6:
            return
        label = path or "(root)"
        if isinstance(node, dict):
            lines.append(f"{label}: object with {len(node)} keys")
            for key, value in list(node.items())[:40]:
                visit(value, f"{path}.{key}" if path else str(key), depth + 1)
        elif isinstance(node, list):
            kinds = sorted({type(x).__name__ for x in node[:50]}) or ["empty"]
            sample = "" if not node or not is_scalar(node[0]) else f" e.g. {short(node[:3])}"
            lines.append(f"{label}: list of {len(node)} ({', '.join(kinds)}){sample}")
            for i, item in enumerate(node[:SAMPLE_ITEMS]):
                if isinstance(item, (dict, list)):
                    visit(item, f"{path}.{i}" if path else str(i), depth + 1)
        else:
            lines.append(f"{label}: {type(node).__name__} = {short(node)}")

    visit(payload, "", 0)
    return "\n".join(lines)


# ---------- checking and applying a plan ----------
def check_plan(payload, plan: dict) -> dict:
    if not isinstance(plan, dict):
        raise ValueError("the plan must be a JSON object")
    layout = str(plan.get("layout", "rows")).strip().lower()
    if layout not in LAYOUTS:
        raise ValueError(f'layout must be one of {", ".join(LAYOUTS)}')
    path = str(plan.get("path") or "").strip().strip(".")
    keep = plan.get("keep") or []
    if not isinstance(keep, list) or len(keep) > 20:
        raise ValueError("keep must be a list of at most 20 paths")
    keep = [str(k).strip().strip(".") for k in keep if str(k).strip()]
    for k in keep:
        if not is_scalar(walk(payload, k)):
            raise ValueError(f'keep path "{k}" must point to a single value, not a list or object')
    node = walk(payload, path)
    if layout == "columns" and not _column_group(node):
        raise ValueError(f'"{path or "(root)"}" is not a group of equal-length lists')
    if layout == "rows" and not (isinstance(node, dict) or (isinstance(node, list) and all(isinstance(x, dict) for x in node))):
        raise ValueError(f'"{path or "(root)"}" is not a list of objects')
    return {"layout": layout, "path": path, "keep": keep, "explanation": str(plan.get("explanation", ""))[:500]}


def apply_plan(payload, plan: dict) -> list[dict]:
    plan = check_plan(payload, plan)
    node = walk(payload, plan["path"])
    if plan["layout"] == "columns":
        lists = {k: v for k, v in node.items() if isinstance(v, list) and v and all(is_scalar(x) for x in v)}
        count = len(next(iter(lists.values())))
        constants = {column_name(k): v for k, v in node.items() if is_scalar(v)}
        rows = [{**{column_name(k): v[i] for k, v in lists.items()}, **constants} for i in range(count)]
    else:
        records = [node] if isinstance(node, dict) else node
        rows = [flatten(r) for r in records]
    if len(rows) > MAX_ROWS:
        raise ValueError(f"The API returned {len(rows)} records; the limit is {MAX_ROWS}.")
    extras = {column_name(k): walk(payload, k) for k in plan["keep"]}
    if extras:
        rows = [{**row, **{k: v for k, v in extras.items() if k not in row}} for row in rows]
    return rows


def make_plan(payload, records_path: str = "", layout: str = "auto", keep=None) -> dict:
    """A plan from the form: empty path + auto = let the rules find the records."""
    path = (records_path or "").strip().strip(".")
    layout = (layout or "auto").strip().lower()
    if layout == "auto":
        if not path:
            plan = guess_plan(payload)
            return check_plan(payload, {**plan, "keep": keep or []})
        layout = "columns" if _column_group(walk(payload, path)) else "rows"
    return check_plan(payload, {"layout": layout, "path": path, "keep": keep or []})


# ---------- incremental loads: keep only rows newer than the last watermark ----------
def _key(value):
    """Numbers compare as numbers, everything else as text (ISO dates sort correctly as text)."""
    if isinstance(value, bool) or value is None or value == "":
        return None
    try:
        return (0, float(value))
    except (TypeError, ValueError):
        return (1, str(value))


def newer_rows(rows: list[dict], column: str, watermark: str | None) -> tuple[list[dict], str | None]:
    """Rows whose `column` is greater than the watermark, and the new watermark (the largest value seen)."""
    column = column_name(column)
    if rows and not any(column in row for row in rows):
        raise ValueError(f'The incremental column "{column}" is not in the rows. Pick one of the columns shown.')
    floor = _key(watermark) if watermark not in (None, "") else None
    keep, best, best_raw = [], floor, watermark
    for row in rows:
        k = _key(row.get(column))
        if k is None:
            continue
        if floor is None or (k[0] == floor[0] and k > floor):
            keep.append(row)
        if best is None or (k[0] == best[0] and k > best):
            best, best_raw = k, row.get(column)
    return keep, (None if best_raw is None else str(best_raw))


def to_csv(rows: list[dict]) -> bytes:
    columns = list(dict.fromkeys(name for row in rows for name in row))
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=columns, restval="")
    writer.writeheader()
    writer.writerows(rows)
    return buffer.getvalue().encode()


AI_SYSTEM = """You map a JSON API response to a table. You see the response's structure, not all of its data.
Answer with one JSON object only:
{"layout": "rows" or "columns", "path": "dot.path to the records ('' for the root)", "keep": ["dot.paths of single values to add to every row"], "explanation": "one sentence"}
- "rows": path points to a list of objects (each object is one row) or to one object.
- "columns": path points to an object holding several lists of the same length; item i of every list is row i (e.g. Open-Meteo "hourly").
- keep: useful single values outside the records, such as latitude, longitude, timezone or a report date. At most 5. Never units or metadata about the API itself.
- Prefer the path with the most records. List indexes are written as numbers, e.g. "data.0.items"."""
