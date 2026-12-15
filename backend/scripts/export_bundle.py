"""Write the Databricks Asset Bundle into <repo>/bundle so GitHub Actions can validate and deploy it.

Run from the repo root:  python backend/scripts/export_bundle.py [--catalog name]
Same files as the Settings "Download Databricks bundle" button. No credentials are written.
"""
import argparse
import os
import shutil
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
REPO = BACKEND.parent
sys.path.insert(0, str(BACKEND))
os.chdir(BACKEND)  # settings read .env relative to the working folder

from app.core.config import use_catalog  # noqa: E402
from app.services import bundle_service  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", help="catalog to export (default: the server's default catalog)")
    args = parser.parse_args()
    if args.catalog:
        use_catalog(args.catalog)

    out = REPO / "bundle"
    if out.exists():
        if not (out / "databricks.yml").exists():
            sys.exit(f"{out} exists but is not a bundle folder - not touching it")
        shutil.rmtree(out)
    for relative, text in bundle_service.build_files().items():
        path = out / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
        print("wrote", path.relative_to(REPO))


if __name__ == "__main__":
    main()
