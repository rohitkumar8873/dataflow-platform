""""Download project": everything built in the current catalog, as one zip.

bundle/   the Databricks Asset Bundle (same as Settings -> Download Databricks bundle)
configs/  saved Bronze sources, Silver rules, Gold tables and dashboards, one JSON file each
No credentials: API keys stay in the Databricks secret scope, and a final scan refuses anything token-like.
"""
import io
import json
import re
import zipfile

from app.services import (
    bi_embed_service, bronze_service, bundle_service, dashboard_service, gold_service, showcase_service, silver_service,
)

NAME_KEYS = ("gold_name", "dashboard_name", "source_name", "name")
TOKEN_RE = re.compile(r"dapi[0-9a-f]{16,}", re.I)  # Databricks personal access token shape


def _name(item, index: int) -> str:
    if isinstance(item, dict):
        for key in NAME_KEYS:
            if item.get(key):
                return str(item[key])
    return f"item_{index}"


def _safe(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]", "_", name)[:100] or "item"


def _dump(value) -> str:
    return json.dumps(value, indent=2, sort_keys=True, default=str) + "\n"


def _dashboards() -> list:
    full = []
    for index, item in enumerate(dashboard_service.list_dashboards()):
        try:
            full.append(dashboard_service.get_dashboard(_name(item, index)))
        except Exception:  # noqa: BLE001 - the list entry is still worth exporting
            full.append(item)
    return full


def collect() -> dict[str, list]:
    return {
        "bronze_sources": bronze_service.list_sources(),
        "silver_configs": silver_service.list_configs(),
        "gold_configs": gold_service.list_configs(),
        "dashboards": _dashboards(),
    }


def _bi_dashboards(files: dict[str, str]) -> str:
    """dashboards/README.md and configs/bi_dashboards.json for the Databricks AI/BI dashboards (if any)."""
    try:
        text = bi_embed_service.export_markdown(showcase_service.load().get("last_url") or "")
        if not text:
            return ""
        files["dashboards/README.md"] = text
        files["configs/bi_dashboards.json"] = _dump(bi_embed_service.status()["dashboards"])
    except Exception:  # noqa: BLE001 - the export still works without them
        return ""
    return "\n- `dashboards/README.md`: the Databricks AI/BI dashboards on Gold, shown live in the app and on the site."


def build_files() -> dict[str, str]:
    files = {f"bundle/{path}": text for path, text in bundle_service.build_files().items()}
    counts = {}
    for folder, items in collect().items():
        counts[folder] = len(items)
        for index, item in enumerate(items):
            path = f"configs/{folder}/{_safe(_name(item, index))}.json"
            if path in files:  # two items with the same name: keep both
                path = path.replace(".json", f"_{index}.json")
            files[path] = _dump(item)

    bi_note = _bi_dashboards(files)
    project = re.search(r'name: "([^"]+)"', files["bundle/databricks.yml"]).group(1)
    summary = "\n".join(f"- `configs/{folder}/`: {count} item(s)" for folder, count in counts.items())
    files["README.md"] = f"""# {project}: exported from DataFlow

{summary}
- `bundle/`: Databricks Asset Bundle. See `bundle/README.md` (`databricks bundle validate`, then `deploy`).{bi_note}

The JSON files are the saved configs exactly as DataFlow stores them in the catalog's `metadata` schema.
Keep them in Git to track changes. No credentials are included: API keys stay in the Databricks secret scope.
"""
    leaked = [path for path, text in files.items() if TOKEN_RE.search(text)]
    if leaked:
        raise ValueError(f"Export stopped: something token-like was found in {', '.join(leaked)}.")
    return files


def build_zip() -> tuple[bytes, str]:
    files = build_files()
    project = re.search(r'name: "([^"]+)"', files["bundle/databricks.yml"]).group(1)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for path, text in files.items():
            archive.writestr(f"{project}_project/{path}", text)
    return buffer.getvalue(), f"{project}_project.zip"
