import io
import posixpath
from pathlib import Path
from itertools import islice
from app.services import bronze_service

from databricks.sdk.service import pipelines
from databricks.sdk.service.workspace import ImportFormat

from app.core.config import get_settings
from app.services.databricks_service import get_workspace_client

PIPELINE_DIR = Path(__file__).resolve().parents[2] / "pipelines"  # backend/pipelines


def bronze_pipeline_spec(source_path: str) -> dict:
    s = get_settings()
    config_table = f"{s.databricks_catalog}.{s.databricks_metadata_schema}.{s.databricks_bronze_config_table}"
    silver_config_table = f"{s.databricks_catalog}.{s.databricks_metadata_schema}.{s.databricks_silver_config_table}"
    gold_config_table = f"{s.databricks_catalog}.{s.databricks_metadata_schema}.{s.databricks_gold_config_table}"

    return {
        "name": s.databricks_bronze_pipeline_name,
        "catalog": s.databricks_catalog,
        "schema": s.databricks_bronze_schema,
        "serverless": True,  # Free Edition: serverless only
        "continuous": False,  # triggered runs, so compute stops when a run ends
        "channel": "CURRENT",
        "libraries": [pipelines.PipelineLibrary(file=pipelines.FileLibrary(path=source_path))],
               "configuration": {
            "dataflow.bronze_config_table": config_table,
            "dataflow.silver_config_table": silver_config_table,
            "dataflow.gold_config_table": gold_config_table,
        },
    }


def find_pipeline_id(name: str) -> str | None:
    client = get_workspace_client()
    for p in client.pipelines.list_pipelines(filter=f"name LIKE '{name}'"):
        if p.name == name:
            return p.pipeline_id
    return None


def deploy_bronze_pipeline() -> dict:
    """Upload the pipeline code and create the pipeline, or update it if it exists."""
    s = get_settings()
    client = get_workspace_client()

    local_file = PIPELINE_DIR / "bronze_pipeline.py"
    remote_path = f"{s.databricks_workspace_dir}/pipelines/bronze_pipeline.py"
    client.workspace.mkdirs(posixpath.dirname(remote_path))
    client.workspace.upload(
        remote_path, io.BytesIO(local_file.read_bytes()), format=ImportFormat.AUTO, overwrite=True
    )

    spec = bronze_pipeline_spec(remote_path)
    pipeline_id = find_pipeline_id(spec["name"])
    if pipeline_id:
        client.pipelines.update(pipeline_id, **spec)
        action = "updated"
    else:
        pipeline_id = client.pipelines.create(**spec).pipeline_id
        action = "created"

    return {"pipeline_id": pipeline_id, "action": action, "source_path": remote_path, "name": spec["name"]}

ACTIVE_STATES = {
    "QUEUED", "CREATED", "WAITING_FOR_RESOURCES", "INITIALIZING",
    "RESETTING", "SETTING_UP_TABLES", "RUNNING", "STOPPING",
}


def _bronze_pipeline_id() -> str:
    pipeline_id = find_pipeline_id(get_settings().databricks_bronze_pipeline_name)
    if not pipeline_id:
        raise ValueError("The Bronze pipeline is not deployed yet. Deploy it first.")
    return pipeline_id


def run_bronze_pipeline(full_refresh: bool = False) -> dict:
    enabled = [s["source_name"] for s in bronze_service.list_sources() if s["enabled"]]
    if not enabled:
        raise ValueError("No enabled Bronze sources. Register a source first.")

    pipeline_id = deploy_bronze_pipeline()["pipeline_id"]  # always run the latest code
    client = get_workspace_client()

    latest = client.pipelines.get(pipeline_id).latest_updates or []
    if latest and latest[0].state and latest[0].state.value in ACTIVE_STATES:
        raise ValueError(f"The Bronze pipeline is already running (update {latest[0].update_id}).")

    response = client.pipelines.start_update(pipeline_id, full_refresh=full_refresh)
    return {
        "pipeline_id": pipeline_id,
        "update_id": response.update_id,
        "full_refresh": full_refresh,
        "sources": enabled,
    }


def get_bronze_status(update_id: str | None = None) -> dict:
    pipeline_id = _bronze_pipeline_id()
    client = get_workspace_client()
    pipeline = client.pipelines.get(pipeline_id)

    latest = pipeline.latest_updates or []
    update_id = update_id or (latest[0].update_id if latest else None)
    result = {
        "pipeline_id": pipeline_id,
        "pipeline_state": pipeline.state.value if pipeline.state else None,
        "update": None,
        "errors": [],
    }
    if not update_id:
        return result

    update = client.pipelines.get_update(pipeline_id, update_id).update
    state = update.state.value if update.state else None
    result["update"] = {
        "update_id": update.update_id,
        "state": state,
        "is_active": state in ACTIVE_STATES,
        "full_refresh": update.full_refresh,
        "creation_time": update.creation_time,
    }

    if state == "FAILED":
        events = client.pipelines.list_pipeline_events(pipeline_id, filter="level='ERROR'", max_results=20)
        for event in islice(events, 20):
            if event.origin and event.origin.update_id == update_id:
                detail = event.message or ""
                if event.error and event.error.exceptions:
                    detail = event.error.exceptions[0].message or detail
                result["errors"].append(detail)
    return result