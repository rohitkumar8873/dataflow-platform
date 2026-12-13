"""Read-only: print recent pipeline runs and a sample of the event log."""
import json
from collections import Counter

from app.services.databricks_service import get_workspace_client
from app.services.pipeline_service import _bronze_pipeline_id

client = get_workspace_client()
pipeline_id = _bronze_pipeline_id()
print("pipeline_id:", pipeline_id)

# 1. Recent runs ("updates")
print("\n--- last 5 runs ---")
for u in client.pipelines.list_updates(pipeline_id=pipeline_id, max_results=5).updates or []:
    print(u.update_id, u.state, u.cause, u.creation_time, "full_refresh=", u.full_refresh)

# 2. Raw event log. The SDK's typed events drop the 'details' field,
#    so call the REST endpoint directly to see the full JSON.
raw = client.api_client.do("GET", f"/api/2.0/pipelines/{pipeline_id}/events", query={"max_results": 100})
events = raw.get("events", [])
print(f"\n--- {len(events)} recent events, by type ---")
print(Counter(e.get("event_type") for e in events))

sample = next((e for e in events if e.get("event_type") == "flow_progress"
               and e.get("details", {}).get("flow_progress", {}).get("status") == "COMPLETED"), None)
print("\n--- one COMPLETED flow_progress event ---")
print(json.dumps(sample, indent=2)[:2500] if sample else "none found")