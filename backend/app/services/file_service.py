import io
import json
import re
from pathlib import PurePath

import pandas as pd

from app.core.config import get_settings

UNSAFE_CHARS = re.compile(r"[^A-Za-z0-9._-]+")


def get_extension(filename: str) -> str:
    return PurePath(filename).suffix.lower().lstrip(".")


def sanitize_filename(filename: str) -> str:
    """Keep only the base name and safe characters ("../../x y.csv" -> "x_y.csv")."""
    name = PurePath(filename).name
    name = UNSAFE_CHARS.sub("_", name).strip("._")
    if not name:
        raise ValueError("File name is empty after removing unsafe characters.")
    return name[:150]


def validate_upload(filename: str | None, size: int) -> str:
    """Check name, type and size. Returns the extension."""
    settings = get_settings()
    if not filename:
        raise ValueError("No file name provided.")
    ext = get_extension(filename)
    allowed = settings.upload_allowed_extensions_list
    if ext not in allowed:
        raise ValueError(f"File type '.{ext}' is not allowed. Allowed: {', '.join(allowed)}.")
    if size == 0:
        raise ValueError("The file is empty.")
    if size > settings.upload_max_bytes:
        raise ValueError(f"File is larger than the {settings.upload_max_mb} MB limit.")
    return ext


# ---------- Readers: one function per file type ----------
def _read_csv(data: bytes, nrows: int) -> pd.DataFrame:
    try:
        return pd.read_csv(io.BytesIO(data), nrows=nrows)
    except UnicodeDecodeError:
        return pd.read_csv(io.BytesIO(data), nrows=nrows, encoding="latin-1")


def _read_json(data: bytes, nrows: int) -> pd.DataFrame:
    text = data.decode("utf-8")
    try:
        df = pd.read_json(io.StringIO(text))  # a JSON array of objects
    except ValueError:
        df = pd.read_json(io.StringIO(text), lines=True)  # JSON Lines, one object per line
    return df.head(nrows)


def _read_excel(data: bytes, nrows: int) -> pd.DataFrame:
    return pd.read_excel(io.BytesIO(data), nrows=nrows, engine="openpyxl")


def _read_parquet(data: bytes, nrows: int) -> pd.DataFrame:
    return pd.read_parquet(io.BytesIO(data)).head(nrows)


READERS = {
    "csv": _read_csv,
    "json": _read_json,
    "xlsx": _read_excel,
    "parquet": _read_parquet,
}


def build_preview(data: bytes, ext: str) -> dict:
    """Parse the first rows and return columns (with inferred types) and sample rows."""
    settings = get_settings()
    reader = READERS.get(ext)
    if reader is None:
        raise ValueError(f"No reader configured for '.{ext}' files.")
    try:
        df = reader(data, settings.upload_preview_rows)
    except Exception as exc:
        raise ValueError(f"Could not read the file as {ext.upper()}: {exc}") from exc
    if len(df.columns) == 0:
        raise ValueError("No columns found in the file.")

    columns = [{"name": str(col), "type": str(dtype)} for col, dtype in df.dtypes.items()]
    # to_json handles NaN -> null and dates -> ISO strings, so the result is valid JSON
    rows = json.loads(df.to_json(orient="records", date_format="iso"))
    return {"columns": columns, "rows": rows, "preview_row_count": len(rows)}