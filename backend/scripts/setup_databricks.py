"""Set up the server's workspace for DataFlow (idempotent): catalog, schemas, volume, metadata tables, pipeline.

Run from backend/:  python -m scripts.setup_databricks
The SQL lives in app/services/setup_service.py (the same code as the "Set up my workspace" button).
"""
from app.services.setup_service import run_setup, setup_status

print("Running setup (the warehouse may need a minute to start)...")
for step in run_setup()["steps"]:
    print(f"  {step['status']:6} {step['label']}", step.get("error", ""))
print("Ready:", setup_status()["ready"])
