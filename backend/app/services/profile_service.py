"""Data profiling: per-column stats, small histograms and suggested Silver rules for one file.

Runs in the backend with pandas on the file itself (no SQL warehouse, so it is quick and free). Used right
after a file is chosen on File Upload, and on the Silver page for a source's latest landed file.
Suggestions use the Bronze column names and pass the same pydantic model as the Silver form, so they are
safe to load into the form. Nothing is saved here.
"""
import io
import json
import re
from datetime import datetime

import numpy as np
import pandas as pd
from pydantic import ValidationError

from app.schemas.silver import IDENTIFIER, SilverConfigRequest
from app.services import databricks_service, file_service
from app.services.ai_plan_service import clean_column, to_landing_file
from app.services.databricks_service import quote_identifier
from app.services.upload_service import uploads_table

MAX_ROWS = 200_000
TOP_VALUES = 5
BINS = 10
PARSE_SHARE = 0.9  # a text column is "really" numbers/dates when at least this share of values parse
# Spark pattern -> Python pattern, for dates stored as text
DATE_FORMATS = {
    "yyyy-MM-dd": "%Y-%m-%d",
    "dd/MM/yyyy": "%d/%m/%Y",
    "MM/dd/yyyy": "%m/%d/%Y",
    "dd-MM-yyyy": "%d-%m-%Y",
    "yyyy/MM/dd": "%Y/%m/%d",
    "dd.MM.yyyy": "%d.%m.%Y",
}
NON_NEGATIVE_HINTS = ("qty", "quantity", "price", "amount", "cost", "stock", "total", "count")
VALID_NAME = re.compile(IDENTIFIER)


# ---------- Reading ----------
def read_frame(data: bytes, ext: str) -> pd.DataFrame:
    """The whole file (up to MAX_ROWS). CSV is read as text, like the raw file, so text problems are visible."""
    try:
        if ext == "csv":
            try:
                return pd.read_csv(io.BytesIO(data), dtype=str, keep_default_na=False, nrows=MAX_ROWS)
            except UnicodeDecodeError:
                return pd.read_csv(io.BytesIO(data), dtype=str, keep_default_na=False, nrows=MAX_ROWS,
                                   encoding="latin-1")
        if ext == "json":  # raw values, no date or number guessing, so mixed types stay visible
            records = json.loads(data.decode("utf-8"))
            records = records if isinstance(records, list) else [records]
            return pd.DataFrame.from_records([r for r in records[:MAX_ROWS] if isinstance(r, dict)], coerce_float=False)
        return file_service.READERS[ext](data, MAX_ROWS)
    except Exception as exc:  # noqa: BLE001 - any parse error means the file can't be profiled
        raise ValueError(f"Could not read the file as {ext.upper()}: {exc}") from exc


# ---------- Small helpers ----------
def _py(value):
    """numpy / pandas values -> plain JSON values."""
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return None
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        return None if np.isnan(value) else round(float(value), 4)
    if isinstance(value, (pd.Timestamp, datetime)):
        return value.isoformat()[:19]
    return value


def _is_text_dtype(series: pd.Series) -> bool:
    """Strings, or a mix of types (e.g. 3 and "3"): Bronze reads such a column as text."""
    t = pd.api.types
    return not (t.is_numeric_dtype(series) or t.is_bool_dtype(series) or t.is_datetime64_any_dtype(series))


def _blank(series: pd.Series) -> pd.Series:
    return series.isna() | series.astype(str).str.strip().eq("")


def _date_formats(text: pd.Series) -> tuple[list[str], float]:
    """Spark date patterns that together parse most values, and the share they parse."""
    left = text.str.strip()
    total = len(left)
    if not total:
        return [], 0.0
    chosen = []
    for spark_fmt, py_fmt in DATE_FORMATS.items():
        ok = pd.to_datetime(left, format=py_fmt, errors="coerce").notna()
        if ok.any():
            chosen.append(spark_fmt)
            left = left[~ok]
        if left.empty:
            break
    return chosen, 1 - len(left) / total


def _histogram(values: pd.Series) -> list[dict]:
    if values.empty:
        return []
    if (values % 1 == 0).all() and values.nunique() <= 20:  # a few whole numbers: one bar per value
        counts = values.value_counts().sort_index()
        return [{"from": _py(v), "to": _py(v), "count": int(c)} for v, c in counts.items()]
    counts, edges = np.histogram(values, bins=BINS)
    return [{"from": _py(edges[i]), "to": _py(edges[i + 1]), "count": int(c)} for i, c in enumerate(counts)]


# ---------- One column ----------
def profile_column(name: str, series: pd.Series, rows: int, text_in_bronze: bool) -> dict:
    """Stats for one column, plus the Silver rule and checks it seems to need (with a reason for each)."""
    bronze_name = clean_column(name)
    blank = _blank(series)
    filled = series[~blank]
    as_text = filled.astype(str)
    numbers = pd.to_numeric(as_text.str.strip(), errors="coerce") if not filled.empty else pd.Series(dtype=float)
    number_share = numbers.notna().mean() if len(numbers) else 0.0

    col = {
        "name": str(name),
        "bronze_name": bronze_name,
        "nulls": int(blank.sum()),
        "null_pct": round(100 * blank.sum() / rows, 1) if rows else 0.0,
        "distinct": int(filled.astype(str).nunique()),
        "issues": [],
    }
    rule: dict = {}
    checks: list[dict] = []

    is_datetime = pd.api.types.is_datetime64_any_dtype(series)
    is_bool = pd.api.types.is_bool_dtype(series)
    # Codes such as zip codes or '007' keep their leading zeros, so they stay text
    leading_zero = bool(as_text.str.strip().str.match(r"^0\d").any()) if not filled.empty else False
    is_number = not is_bool and (
        pd.api.types.is_numeric_dtype(series) or (len(numbers) > 0 and number_share >= PARSE_SHARE and not leading_zero)
    )
    date_fmts, date_share = ([], 0.0) if (is_number or is_datetime or is_bool) else _date_formats(as_text)

    if is_bool:
        col["kind"] = "boolean"
    elif is_datetime or date_share >= PARSE_SHARE:
        col["kind"] = "date"
        if is_datetime:
            col.update(min=_py(filled.min()), max=_py(filled.max()))
        else:
            parsed = pd.concat(
                [pd.to_datetime(as_text.str.strip(), format=DATE_FORMATS[f], errors="coerce") for f in date_fmts], axis=1
            ).bfill(axis=1).iloc[:, 0]
            col.update(min=_py(parsed.min()), max=_py(parsed.max()), date_formats=date_fmts)
            if text_in_bronze:
                rule.update(cast="date", date_formats=date_fmts)
                why = "mixed date formats" if len(date_fmts) > 1 else "dates stored as text"
                col["issues"].append(f"{why}: {', '.join(date_fmts)}")
    elif is_number:
        col["kind"] = "number"
        values = numbers.dropna()
        col.update(min=_py(values.min()), max=_py(values.max()), mean=_py(values.mean()), histogram=_histogram(values))
        bad = int(numbers.isna().sum())
        if text_in_bronze:
            whole = bool(len(values)) and bool((values % 1 == 0).all())
            rule["cast"] = "bigint" if whole else "double"
            col["issues"].append(
                f"{bad} value(s) are not numbers, e.g. '{as_text[numbers.isna()].iloc[0]}'" if bad else "numbers stored as text"
            )
        if len(values) and values.min() < 0 and any(h in bronze_name for h in NON_NEGATIVE_HINTS):
            negatives = int((values < 0).sum())
            col["issues"].append(f"{negatives} negative value(s)")
            checks.append({"name": f"{bronze_name}_not_negative"[:100],
                           "condition": f"{bronze_name} IS NULL OR {bronze_name} >= 0", "action": "warn"})
    else:
        col["kind"] = "text"
        top = as_text.value_counts().head(TOP_VALUES)
        col["top_values"] = [{"value": v[:60], "count": int(c)} for v, c in top.items()]
        padded = int((as_text != as_text.str.strip()).sum())
        if padded:
            rule["trim"] = True
            col["issues"].append(f"{padded} value(s) with extra spaces")
        stripped = as_text.str.strip()
        spellings = stripped.groupby(stripped.str.lower()).nunique()
        mixed = int((spellings > 1).sum())
        if mixed and stripped.str.lower().nunique() <= max(1, len(stripped) // 2):
            uppers = int(stripped.str.isupper().sum())
            rule["case"] = "upper" if uppers > len(stripped) / 2 else "lower"
            col["issues"].append(f"{mixed} value(s) spelled with different case, e.g. "
                                 f"{', '.join(sorted(stripped[stripped.str.lower() == spellings[spellings > 1].index[0]].unique())[:3])}")

    if col["nulls"] and col["kind"] != "date":
        col["issues"].append(f"{col['nulls']} empty value(s) ({col['null_pct']}%)")
        # A short list of categories (e.g. payment mode): name the gap instead of leaving it empty
        if col["kind"] == "text" and 0 < col["distinct"] <= 20 and col["null_pct"] < 50:
            rule["fill_null"] = "Unknown"
            col["issues"][-1] += ", filled with 'Unknown'"
    col["rule"] = rule
    col["checks"] = checks
    return col


# ---------- Whole file ----------
def _key_column(columns: list[dict], distinct_rows: int) -> str | None:
    """A column that is always filled and unique once exact duplicate rows are removed, preferring ID-like names."""
    unique = [c for c in columns
              if c["nulls"] == 0 and c["distinct"] == distinct_rows and distinct_rows > 0 and c["kind"] in ("text", "number")]
    named = [c for c in unique if re.search(r"(^|_)(id|key|code|no|number)$", c["bronze_name"])]
    pick = (named or unique[:1] or [None])[0]
    return pick["bronze_name"] if pick else None


def build_silver_suggestion(columns: list[dict], key: str | None) -> tuple[dict, list[str]]:
    """Silver config from the column suggestions, checked by the same model as the Silver form."""
    usable = [c for c in columns if VALID_NAME.match(c["bronze_name"])]
    config = {
        "primary_keys": [key] if key else [],
        "columns": [{"name": c["bronze_name"], **c["rule"]} for c in usable if c["rule"]],
        "expectations": ([{"name": f"valid_{key}"[:100], "condition": f"{key} IS NOT NULL", "action": "drop"}] if key else [])
        + [chk for c in usable for chk in c["checks"]],
    }
    reasons = [f"{c['bronze_name']}: {'; '.join(c['issues'])}" for c in usable if c["rule"] or c["checks"]]
    if key:
        reasons.insert(0, f"{key}: always filled and unique per record, so it is the key for removing duplicates")
    try:
        return SilverConfigRequest(**config).model_dump(exclude_defaults=True), reasons
    except ValidationError as exc:  # should not happen; never hand the form something it would refuse
        return {}, [f"Suggestions skipped: {exc.errors()[0]['msg']}"]


def profile_frame(df: pd.DataFrame, ext: str) -> dict:
    rows = len(df)
    columns = [
        profile_column(name, df[name], rows, text_in_bronze=ext == "csv" or _is_text_dtype(df[name]))
        for name in df.columns
    ]
    # CSV: Bronze infers types, so a column is only "text in Bronze" when some values don't parse
    if ext == "csv":
        for c in columns:
            if c["kind"] == "number" and "cast" in c["rule"] and not any("not numbers" in i for i in c["issues"]):
                c["rule"].pop("cast")
                c["issues"] = [i for i in c["issues"] if i != "numbers stored as text"]
    cells = rows * len(columns)
    duplicates = int(df.astype(str).duplicated().sum()) if rows else 0
    key = _key_column(columns, rows - duplicates)
    config, reasons = build_silver_suggestion(columns, key)
    return {
        "rows": rows,
        "truncated": rows >= MAX_ROWS,
        "column_count": len(columns),
        "duplicate_rows": duplicates,
        "completeness_pct": round(100 * (1 - sum(c["nulls"] for c in columns) / cells), 1) if cells else 100.0,
        "key_column": key,
        "columns": columns,
        "silver_config": config,
        "reasons": reasons,
    }


def profile_bytes(data: bytes, filename: str) -> dict:
    ext = file_service.validate_upload(filename, len(data))
    if ext == "json":  # JSON Lines are profiled like the JSON array they are stored as
        try:
            data, _, _ = to_landing_file(data, filename, ext)
        except ValueError as exc:
            raise ValueError(f"Could not read the file as JSON: {exc}") from exc
    df = read_frame(data, ext)
    if len(df.columns) == 0:
        raise ValueError("No columns found in the file.")
    return {"file": filename, **profile_frame(df, ext)}


def profile_source(source_name: str) -> dict:
    """Profiles the latest file landed for a source (read back from the volume)."""
    quote_identifier(source_name)
    name = source_name.lower()
    rows = databricks_service.query_rows(
        f"SELECT stored_path, original_filename FROM {uploads_table()} "
        "WHERE source_name = :name ORDER BY uploaded_at DESC LIMIT 1",
        {"name": name},
    )
    if not rows:
        raise ValueError(f"No uploaded files found for source '{name}'.")
    path = rows[0]["stored_path"]
    data = databricks_service.get_workspace_client().files.download(path).contents.read()
    filename = path.rsplit("/", 1)[-1]
    return {"source_name": name, **profile_bytes(data, filename)}
