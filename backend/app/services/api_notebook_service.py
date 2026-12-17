"""The "API to table" Databricks notebook: fetch any JSON API inside Databricks, let the AI find the records,
land them as a CSV in the landing volume (like an upload) and, if asked, run the pipeline so Bronze, Silver and
Gold tables are built.

The notebook is generated from api_shape.py, so the backend and the notebook turn JSON into rows the same way.
The API key never passes through the notebook's parameters: the notebook reads it from the same Databricks
secret scope the Data Sources page saves it to.
"""
import inspect
import io
import json
import re

from databricks.sdk.service.jobs import NotebookTask, SubmitTask
from databricks.sdk.service.workspace import ImportFormat, Language

from app.core.config import get_settings
from app.services import api_shape, api_source_service, databricks_service
from app.services.bronze_service import DEFAULT_READER_OPTIONS
from app.services.api_source_service import SCOPE, SOURCE_RE

NOTEBOOK_NAME = "api_to_table"
RUN_PREFIX = "dataflow_api_to_table"
RUN_TIMEOUT_SECONDS = 900
KEEP_RE = re.compile(r"^[A-Za-z0-9_.\-]{1,200}$")


def notebook_path() -> str:
    return f"{get_settings().databricks_workspace_dir}/notebooks/{NOTEBOOK_NAME}"


def _defaults() -> dict:
    s = get_settings()
    return {
        "catalog": s.databricks_catalog,
        "landing_root": s.landing_volume_path,
        "uploads_table": f"{s.databricks_catalog}.{s.databricks_metadata_schema}.{s.databricks_uploads_table}",
        "ai_endpoint": s.ai_model_endpoint,
        "pipeline_name": s.databricks_bronze_pipeline_name,
        "bronze_config_table": f"{s.databricks_catalog}.{s.databricks_metadata_schema}.{s.databricks_bronze_config_table}",
        "bronze_schema": f"{s.databricks_catalog}.{s.databricks_bronze_schema}",
        "state_table": f"{s.databricks_catalog}.{s.databricks_metadata_schema}.api_sources",
    }


MAIN = r'''
import datetime, os, uuid
from urllib.parse import urlsplit

import pandas as pd
import requests

w = dbutils.widgets.get
source_name, url = w("source_name").strip(), w("url").strip()
catalog = w("catalog").strip()
if not re.match(r"^[a-z][a-z0-9_]{0,59}$", source_name):
    raise ValueError("source_name: lowercase letters, numbers and _ only, starting with a letter.")
parts = urlsplit(url)
if parts.scheme != "https" or not parts.hostname or parts.username or parts.password:
    raise ValueError("url must be a plain https URL (put keys in the secret scope, not in the URL).")

# The key, if one was saved on the Data Sources page. Only its name is known here, never its value in parameters.
headers = {"Accept": "application/json"}
try:
    key = dbutils.secrets.get(SCOPE, f"api_{catalog}_{source_name}")
except Exception:
    key = None
if key:
    header = w("auth_header").strip() or "Authorization"
    headers[header] = f"Bearer {key}" if header.lower() == "authorization" else key

try:
    response = requests.get(url, headers=headers, timeout=20, allow_redirects=False)
except requests.exceptions.RequestException as error:
    raise RuntimeError(
        f"Databricks could not reach {parts.hostname} ({type(error).__name__}). Databricks Free Edition only lets "
        "notebooks call some outside sites. Use 'Fetch now' on the Data Sources page for this API instead."
    ) from None
if 300 <= response.status_code < 400:
    raise RuntimeError("The API redirected. Use the final URL directly.")
if response.status_code >= 400:
    raise RuntimeError(f"The API answered HTTP {response.status_code}.")
if len(response.content) > 10 * 1024 * 1024:
    raise RuntimeError("The API response is larger than 10 MB.")
payload = response.json()
print(f"Fetched {len(response.content):,} bytes from {parts.hostname}")
'''

AI_CELL = r'''
# The AI sees the structure (keys, types, a few values) and proposes a plan. check_plan() validates it,
# and if anything is wrong the rule-based plan is used. The AI never writes code that runs.
def ask_ai(question):
    from databricks.sdk import WorkspaceClient
    from databricks.sdk.service.serving import ChatMessage, ChatMessageRole
    reply = WorkspaceClient().serving_endpoints.query(
        name=w("ai_endpoint"), max_tokens=800, temperature=0.0,
        messages=[ChatMessage(role=ChatMessageRole.SYSTEM, content=AI_SYSTEM),
                  ChatMessage(role=ChatMessageRole.USER, content=question)],
    ).choices[0].message.content or ""
    reply = re.sub(r"```(?:json)?", "", reply)
    return json.loads(reply[reply.find("{"): reply.rfind("}") + 1])

keep = [k.strip() for k in w("keep").split(",") if k.strip()]
plan, how = None, "your settings"
if w("records_path").strip() or w("layout") != "auto":
    plan = make_plan(payload, w("records_path"), w("layout"), keep)
elif w("use_ai") == "yes":
    try:
        plan, how = check_plan(payload, ask_ai("Structure of the API response:\n" + skeleton(payload))), "the AI"
    except Exception as error:
        print(f"The AI could not suggest a plan ({type(error).__name__}); using DataFlow's rules.")
if plan is None:
    plan, how = make_plan(payload, "", "auto", keep), "DataFlow's rules"
print(f"Plan from {how}: {json.dumps(plan)}")
rows = apply_plan(payload, plan)
if not rows:
    raise RuntimeError("The API returned no records.")

# Incremental load: keep only rows newer than the last run's watermark (kept in the saved API sources table)
def save_state(**values):
    sets = ", ".join(f"{k} = :{k}" for k in values)
    try:
        spark.sql(f"UPDATE {w('state_table')} SET {sets}, last_fetched_at = current_timestamp() WHERE source_name = :source",
                  args={**values, "source": source_name})
    except Exception as error:  # not a saved source (or no table yet): nothing to remember
        print(f"Run state not saved ({type(error).__name__}).")

incremental = w("incremental_column").strip()
watermark = None
if incremental:
    try:
        found = spark.sql(f"SELECT last_watermark FROM {w('state_table')} WHERE source_name = :source",
                          args={"source": source_name}).collect()
        watermark = found[0][0] if found else None
    except Exception:
        watermark = None
    fetched = len(rows)
    rows, new_watermark = newer_rows(rows, incremental, watermark)
    print(f"Incremental on {incremental}: {len(rows)} of {fetched} rows are newer than {watermark or '(first run)'}")
    if not rows:
        save_state(last_rows=0)
        dbutils.notebook.exit(json.dumps({"rows": 0, "plan": plan, "plan_from": how, "skipped": "no new rows",
                                          "watermark": watermark, "pipeline_update_id": None}))
display(pd.DataFrame(rows[:1000]).astype(str))
'''

LAND_CELL = r'''
# Land the rows as a CSV, exactly like an upload, so the normal Bronze -> Silver -> Gold pipeline picks it up.
now = datetime.datetime.now(datetime.timezone.utc)
folder = f"{w('landing_root')}/{source_name}/{now:%Y/%m/%d}"
os.makedirs(folder, exist_ok=True)
stored_path = f"{folder}/{now:%H%M%S}_{source_name}_api.csv"
body = to_csv(rows)
with open(stored_path, "wb") as f:
    f.write(body)

columns = [{"name": c, "type": str(t)} for c, t in pd.DataFrame(rows[:1000]).dtypes.items()]
spark.sql(
    f"""INSERT INTO {w('uploads_table')}
        (upload_id, source_name, original_filename, stored_path, file_type, size_bytes, column_schema,
         uploaded_by, uploaded_at, status)
        VALUES (:id, :source, :file, :path, 'csv', :size, :cols, 'api_notebook', current_timestamp(), 'LANDED')""",
    args={"id": str(uuid.uuid4()), "source": source_name, "file": f"{source_name}_api.csv", "path": stored_path,
          "size": len(body), "cols": json.dumps(columns)},
)
print(f"Landed {len(rows):,} rows at {stored_path}")

# Register (or re-enable) the source for Bronze, the same way the Bronze page does. Safe to repeat.
spark.sql(
    f"""MERGE INTO {w('bronze_config_table')} AS t
        USING (SELECT :source AS source_name, 'csv' AS file_format, :landing AS landing_path, :target AS target_table,
                      :options AS reader_options) AS s
        ON t.source_name = s.source_name
        WHEN MATCHED THEN UPDATE SET
          reader_options = CASE WHEN t.file_format = 'csv' THEN t.reader_options ELSE s.reader_options END,
          file_format = 'csv', landing_path = s.landing_path, target_table = s.target_table, enabled = true,
          updated_at = current_timestamp()
        WHEN NOT MATCHED THEN INSERT
          (source_name, file_format, landing_path, target_table, reader_options, enabled, created_at, updated_at)
          VALUES (s.source_name, 'csv', s.landing_path, s.target_table, s.reader_options, true,
                  current_timestamp(), current_timestamp())""",
    args={"source": source_name, "landing": f"{w('landing_root')}/{source_name}/",
          "target": f"{w('bronze_schema')}.{source_name}", "options": CSV_READER_OPTIONS},
)
print(f"Bronze source registered: the next pipeline run creates {w('bronze_schema')}.{source_name}")

save_state(last_rows=len(rows), **({"last_watermark": new_watermark} if incremental else {}))

update_id = None
if w("run_pipeline") == "yes":
    from databricks.sdk import WorkspaceClient
    client = WorkspaceClient()
    found = [p for p in client.pipelines.list_pipelines(filter=f"name LIKE '{w('pipeline_name')}'")
             if p.name == w("pipeline_name")]
    if found:
        try:
            update_id = client.pipelines.start_update(found[0].pipeline_id).update_id
            print(f"Started the pipeline {w('pipeline_name')}: Bronze, Silver and Gold tables will refresh.")
        except Exception as error:
            print(f"The pipeline did not start ({type(error).__name__}): it may be running already. Run it later.")
    else:
        print("No pipeline yet: deploy it once from the Bronze page, then run it.")

dbutils.notebook.exit(json.dumps({"rows": len(rows), "stored_path": stored_path,
                                  "watermark": new_watermark if incremental else None,
                                  "bronze_table": f"{w('bronze_schema')}.{source_name}", "plan": plan, "plan_from": how,
                                  "columns": [c["name"] for c in columns], "pipeline_update_id": update_id}))
'''


def build_notebook() -> str:
    d = _defaults()
    shape = inspect.getsource(api_shape)
    widgets = "\n".join([
        'dbutils.widgets.text("source_name", "", "1. Source name (becomes the table name)")',
        'dbutils.widgets.text("url", "", "2. API URL (https)")',
        'dbutils.widgets.text("records_path", "", "3. Records path (empty: let the AI find it)")',
        'dbutils.widgets.dropdown("layout", "auto", ["auto", "rows", "columns"], "4. Layout")',
        'dbutils.widgets.text("keep", "", "5. Extra values for every row (comma separated)")',
        'dbutils.widgets.dropdown("use_ai", "yes", ["yes", "no"], "6. Use AI to find the records")',
        'dbutils.widgets.dropdown("run_pipeline", "yes", ["yes", "no"], "7. Run the pipeline after landing")',
        'dbutils.widgets.text("auth_header", "Authorization", "Auth header")',
        'dbutils.widgets.text("incremental_column", "", "Incremental column (only newer rows land)")',
        *[f'dbutils.widgets.text("{k}", {json.dumps(v)}, "{k}")' for k, v in d.items()],
    ])
    cells = [
        "# MAGIC %md\n"
        "# MAGIC # DataFlow: any API to a table\n"
        "# MAGIC Fill in the widgets at the top and click **Run all**. The notebook fetches the API, the AI works out\n"
        "# MAGIC where the records are (also column-style data such as Open-Meteo), and the rows land in the landing\n"
        "# MAGIC volume like an upload. Choose *Run the pipeline* to build the Bronze, Silver and Gold tables right away.\n"
        "# MAGIC\n"
        "# MAGIC API keys: save the key once on DataFlow's Data Sources page. This notebook reads it from the\n"
        "# MAGIC Databricks secret scope; never paste a key here.\n"
        "# MAGIC\n"
        "# MAGIC *Generated by DataFlow. Changes here are overwritten the next time DataFlow deploys it.*",
        widgets,
        "# JSON -> rows: the same code DataFlow's backend uses (api_shape.py)\n"
        f"SCOPE = {json.dumps(SCOPE)}\nCSV_READER_OPTIONS = {json.dumps(json.dumps(DEFAULT_READER_OPTIONS['csv']))}\n{shape}",
        MAIN.strip(),
        AI_CELL.strip(),
        LAND_CELL.strip(),
    ]
    return "# Databricks notebook source\n" + "\n\n# COMMAND ----------\n\n".join(cells) + "\n"


def deploy_notebook() -> str:
    client = databricks_service.get_workspace_client()
    path = notebook_path()
    client.workspace.mkdirs(path.rsplit("/", 1)[0])
    client.workspace.upload(path, io.BytesIO(build_notebook().encode()), format=ImportFormat.SOURCE,
                            language=Language.PYTHON, overwrite=True)
    return path


def _run_name(source_name: str) -> str:
    return f"{RUN_PREFIX}__{get_settings().databricks_catalog}__{source_name}"


def notebook_params(source_name: str, url: str, records_path: str = "", layout: str = "auto",
                    keep: list[str] | None = None, auth_header: str = "Authorization", use_ai: bool = True,
                    run_pipeline: bool = True, incremental_column: str = "") -> dict:
    """Checked parameters for one notebook run (also used for the tasks of the scheduled job)."""
    source_name = source_name.strip()
    if not SOURCE_RE.match(source_name):
        raise ValueError("Source name: lowercase letters, numbers and _ only, starting with a letter.")
    api_source_service.check_url(url)
    keep = [k.strip() for k in keep or [] if k.strip()]
    for value in [records_path, incremental_column, *keep]:
        if value and not KEEP_RE.match(value):
            raise ValueError("Paths may use letters, numbers, _, - and dots only.")
    if auth_header and not api_source_service.HEADER_RE.match(auth_header.strip()):
        raise ValueError("The header name may use letters, numbers and - only.")
    if layout not in ("auto", "rows", "columns"):
        raise ValueError("layout must be auto, rows or columns.")
    return {**_defaults(), "source_name": source_name, "url": url.strip(), "records_path": (records_path or "").strip(),
            "layout": layout, "keep": ",".join(keep), "auth_header": (auth_header or "").strip() or "Authorization",
            "use_ai": "yes" if use_ai else "no", "run_pipeline": "yes" if run_pipeline else "no",
            "incremental_column": (incremental_column or "").strip()}


def start_run(source_name: str, url: str, records_path: str = "", layout: str = "auto", keep: list[str] | None = None,
              auth_header: str = "Authorization", use_ai: bool = True, run_pipeline: bool = True,
              api_key: str | None = None, incremental_column: str = "") -> dict:
    params = notebook_params(source_name, url, records_path, layout, keep, auth_header, use_ai, run_pipeline,
                             incremental_column)
    if api_key:  # saved to the secret scope; the notebook reads it there, it never goes into the run's parameters
        api_source_service.save_key(params["source_name"], api_key)
    path = deploy_notebook()
    client = databricks_service.get_workspace_client()
    waiter = client.jobs.submit(
        run_name=_run_name(params["source_name"]),
        timeout_seconds=RUN_TIMEOUT_SECONDS,
        tasks=[SubmitTask(task_key="api_to_table", notebook_task=NotebookTask(notebook_path=path, base_parameters=params))],
    )
    run_id = waiter.response.run_id
    return {"run_id": run_id, "notebook_path": path, **run_status(run_id)}


def _first_line(text: str | None) -> str:
    lines = [line.strip() for line in (text or "").splitlines() if line.strip()]
    return lines[-1][:400] if lines else "The notebook run failed."


def run_status(run_id: int) -> dict:
    client = databricks_service.get_workspace_client()
    run = client.jobs.get_run(run_id)
    if not (run.run_name or "").startswith(f"{RUN_PREFIX}__{get_settings().databricks_catalog}__"):
        raise ValueError("This run was not started by DataFlow's API notebook in this catalog.")
    state = run.state
    life = state.life_cycle_state.value if state and state.life_cycle_state else "PENDING"
    result = state.result_state.value if state and state.result_state else None
    out = {"run_id": run_id, "state": life, "result": result, "done": life in {"TERMINATED", "SKIPPED", "INTERNAL_ERROR"},
           "ok": result == "SUCCESS", "run_page_url": run.run_page_url, "output": None, "error": None}
    if out["done"] and run.tasks:
        output = client.jobs.get_run_output(run.tasks[0].run_id)
        if out["ok"] and output.notebook_output and output.notebook_output.result:
            try:
                out["output"] = json.loads(output.notebook_output.result)
            except ValueError:
                out["output"] = {"message": output.notebook_output.result[:400]}
        elif not out["ok"]:
            out["error"] = _first_line(output.error) if output.error else (state.state_message or "The notebook run failed.")
    return out
