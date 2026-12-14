"""Create only the metadata tables (idempotent). Run from backend/:  python -m scripts.create_metadata_tables"""
from app.services.setup_service import run_setup


def main():
    for step in run_setup(steps={"tables"}, deploy=False)["steps"]:
        print(f"{step['status']:6} {step['label']}", step.get("error", ""))


if __name__ == "__main__":
    main()
