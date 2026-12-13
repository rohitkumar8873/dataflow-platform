"""Read-only: time each event-log call to find the slow one."""
import time

from app.services.databricks_service import get_workspace_client
from app.services.pipeline_service import _bronze_pipeline_id

client = get_workspace_client()
pid = _bronze_pipeline_id()
path = f"/api/2.0/pipelines/{pid}/events"


def timed(label, query):
    print(f"{label} ...", flush=True)
    t = time.time()
    page = client.api_client.do("GET", path, query=query)
    print(f"  {len(page.get('events', []))} events in {time.time() - t:.1f}s, "
          f"next token: {'yes' if page.get('next_page_token') else 'no'}", flush=True)
    return page


p1 = timed("A. page 1, 100 events", {"max_results": 100})
timed("B. page 1, 25 events", {"max_results": 25})
timed("C. only update_progress-sized: level=INFO, 100", {"max_results": 100, "filter": "level='INFO'"})
if p1.get("next_page_token"):
    timed("D. page 2 via page_token", {"page_token": p1["next_page_token"]})