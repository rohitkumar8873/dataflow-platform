"""Build a Databricks Asset Bundle (DAB) from what DataFlow already knows. No credentials go in it."""
import io
import json
import re
import zipfile

from app.services import databricks_service, pipeline_files, pipeline_service

SKIP_KEYS = {"id", "pipeline_id", "allow_duplicate_names", "dry_run", "root_path"}


# ---------- tiny YAML writer (JSON strings are valid YAML, so no extra library) ----------
def _scalar(value) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, dict):
        return "{}"
    if isinstance(value, list):
        return "[]"
    return json.dumps(str(value))


def to_yaml(value, indent: int = 0) -> list[str]:
    pad, lines = "  " * indent, []
    if isinstance(value, dict):
        for key, item in value.items():
            if isinstance(item, (dict, list)) and item:
                lines.append(f"{pad}{key}:")
                lines.extend(to_yaml(item, indent + 1))
            else:
                lines.append(f"{pad}{key}: {_scalar(item)}")
    else:
        for item in value:
            if isinstance(item, (dict, list)) and item:
                sub = to_yaml(item, indent + 1)
                lines.append(f"{pad}- {sub[0].lstrip()}")
                lines.extend(sub[1:])
            else:
                lines.append(f"{pad}- {_scalar(item)}")
    return lines


def _yaml_text(value) -> str:
    return "\n".join(to_yaml(value)) + "\n"


# ---------- inputs ----------
def _plain(value):
    """SDK objects, enums, dicts and lists -> plain JSON-like values, without None."""
    if hasattr(value, "as_dict"):
        return _plain(value.as_dict())
    if isinstance(value, dict):
        return {k: _plain(v) for k, v in value.items() if v is not None}
    if isinstance(value, (list, tuple)):
        return [_plain(v) for v in value]
    if hasattr(value, "value") and not isinstance(value, (str, int, float, bool)):
        return value.value
    return value


def _host() -> str:
    host = (databricks_service.current_host() or "").strip().rstrip("/")
    return host if host.startswith("http") else f"https://{host}"


# ---------- the bundle ----------
def build_files() -> dict[str, str]:
    placeholder = "/__dataflow_bundle_source__"  # replaced below by the bundled files
    spec = _plain(pipeline_service.bronze_pipeline_spec(placeholder))
    spec = {k: v for k, v in spec.items() if k not in SKIP_KEYS and k != "libraries"}
    if placeholder in json.dumps(spec):
        raise ValueError("The pipeline spec uses its source path outside 'libraries'; the bundle can't rewrite it.")
    sources = pipeline_files.layer_sources()
    spec["libraries"] = [{"file": {"path": f"../src/{name}"}} for name in sources]

    catalog = str(spec.get("catalog") or "dataflow")
    bundle = re.sub(r"[^A-Za-z0-9_]", "_", f"dataflow_{catalog}")
    databricks_yml = {
        "bundle": {"name": bundle},
        "include": ["resources/*.yml"],
        "targets": {"dev": {"mode": "development", "default": True, "workspace": {"host": _host()}}},
    }
    pipeline_yml = {"resources": {"pipelines": {"dataflow_pipeline": spec}}}
    job_yml = {"resources": {"jobs": {"dataflow_refresh": {
        "name": f"{spec.get('name', bundle)} refresh",
        "tasks": [{"task_key": "refresh_pipeline",
                   "pipeline_task": {"pipeline_id": "${resources.pipelines.dataflow_pipeline.id}"}}],
    }}}}
    readme = pipeline_files.readme(f"""
## Deploy this bundle

This folder is a Databricks Asset Bundle (`{bundle}`). Nothing secret is stored in it.

| Path | What it is |
|---|---|
| `databricks.yml` | bundle name and target workspace |
| `resources/dataflow_pipeline.yml` | the pipeline: the three layer files and their settings |
| `resources/dataflow_job.yml` | a job that runs the pipeline |
| `src/*.py` | Bronze, Silver and Gold layer code |
| `src/dashboards/*.sql` | the queries behind your dashboards (not deployed as pipeline code) |

    databricks auth login --host {_host()}   # once; uses your own CLI login
    databricks bundle validate
    databricks bundle deploy                 # target dev: names get a [dev you] prefix
    databricks bundle run dataflow_refresh   # run the pipeline through the job

`databricks bundle destroy` removes what this bundle deployed. The rules stay in `{catalog}.metadata`.
""")
    return {
        "databricks.yml": _yaml_text(databricks_yml),
        "resources/dataflow_pipeline.yml": _yaml_text(pipeline_yml),
        "resources/dataflow_job.yml": _yaml_text(job_yml),
        **{f"src/{name}": code for name, code in sources.items()},
        **{f"src/{path}": text for path, text in pipeline_files.dashboard_files().items()},
        "README.md": readme,
    }


def build_zip() -> tuple[bytes, str]:
    files = build_files()
    name = re.search(r'name: "([^"]+)"', files["databricks.yml"]).group(1)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for path, text in files.items():
            archive.writestr(f"{name}/{path}", text)
    return buffer.getvalue(), f"{name}_bundle.zip"
