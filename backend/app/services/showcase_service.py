"""Showcase: the texts, images and diagrams of a public website that explains this project.

Everything is stored per catalog (one catalog = one project):
- texts, the errors-faced list and image captions: JSON under the key "showcase" in `metadata.project_info`
- image files: in the landing volume under `_showcase/` (Bronze only reads each source's own folder)
The diagrams are not stored: they are drawn from the saved configs every time, so they never go stale.
Nothing here holds a credential; the Vercel token lives in the Databricks secret scope (vercel_service).
"""
import io
import json
import re
import uuid

from app.core.config import get_settings
from app.services import (
    bronze_service, dashboard_service, databricks_service, gold_service, lineage_service, project_info_service,
    silver_service,
)

KEY = "showcase"
MAX_TEXT = 4000
MAX_ERRORS = 20
MAX_IMAGES = 12
MAX_IMAGE_BYTES = 3 * 1024 * 1024
IMAGE_KINDS = {"dashboard": "Dashboard", "pipeline": "Pipeline", "page": "Screenshot", "other": "Other"}

# key, title, hint for the editor. The order is the order on the website.
FIELDS = [
    ("agenda", "Agenda", "One or two sentences: what this project does and for whom."),
    ("business_problem", "Business problem", "The problem before this project: who needed what, and what got in the way."),
    ("implementation", "Implementation", "How you solved it, in a short paragraph."),
    ("how_it_works", "How it works", "The steps from raw data to dashboard. Start lines with '- ' for a list."),
    ("key_features", "Key features", "One feature per line, starting with '- '."),
    ("architecture", "Architecture", "The layers and services. The pipeline and model diagrams are added for you."),
    ("data_ingestion", "Data ingestion", "Where the data comes from and how it lands."),
    ("transformations", "Transformations", "Cleaning rules in Silver and summaries in Gold."),
    ("data_quality", "Data quality", "The checks and what happens to rows that fail."),
    ("implementation_details", "Implementation details", "Tech stack, notable decisions, trade-offs."),
    ("phases", "Phases", "One phase per line, starting with '- '."),
    ("project_structure", "Project structure", "Schemas, tables and folders."),
    ("in_scope", "In scope", "One item per line, starting with '- '."),
    ("out_of_scope", "Out of scope", "One item per line, starting with '- '."),
    ("assumptions", "Assumptions", "One item per line, starting with '- '."),
    ("security_notes", "Security notes", "How credentials and access are handled."),
    ("future_improvements", "Future improvements", "One idea per line, starting with '- '."),
]
FIELD_KEYS = [f[0] for f in FIELDS]
AUTO_KEY_RE = re.compile(r"^(pipeline|dashboard:[a-z0-9_]{1,100})$")  # images captured from the app itself
VERCEL_NAME_RE = re.compile(r"^[a-z0-9]([a-z0-9._-]{0,98}[a-z0-9])?$")


# ---------- stored showcase data ----------
def _empty() -> dict:
    return {"sections": {k: "" for k in FIELD_KEYS}, "errors": [], "images": [], "vercel_project": "", "last_url": ""}


def load() -> dict:
    data = _empty()
    raw = project_info_service.get_raw(KEY)
    if raw:
        try:
            stored = json.loads(raw)
        except ValueError:
            stored = {}
        data["sections"].update({k: str(v) for k, v in (stored.get("sections") or {}).items() if k in FIELD_KEYS})
        for key in ("errors", "images"):
            data[key] = [x for x in stored.get(key) or [] if isinstance(x, dict)]
        for key in ("vercel_project", "last_url"):
            data[key] = str(stored.get(key) or "")
    return data


def _store(data: dict) -> None:
    project_info_service.put_raw(KEY, json.dumps(data, ensure_ascii=False))


def _clean_text(value, limit: int, label: str) -> str:
    text = "\n".join(line.rstrip() for line in str(value or "").replace("\r\n", "\n").split("\n")).strip()
    if len(text) > limit:
        raise ValueError(f"{label} can be at most {limit} characters.")
    return text


def save_texts(sections: dict, errors: list[dict]) -> dict:
    data = load()
    titles = dict((k, t) for k, t, _ in FIELDS)
    for key, value in (sections or {}).items():
        if key not in titles:
            raise ValueError(f"Unknown section: {key}.")
        data["sections"][key] = _clean_text(value, MAX_TEXT, titles[key])
    if len(errors or []) > MAX_ERRORS:
        raise ValueError(f"Keep the errors-faced list to {MAX_ERRORS} items.")
    clean = []
    for item in errors or []:
        row = {k: _clean_text(item.get(k), 600, f"Error {k}") for k in ("problem", "cause", "fix")}
        if row["problem"]:
            clean.append(row)
    data["errors"] = clean
    _store(data)
    return data


def set_vercel(project: str | None = None, last_url: str | None = None) -> None:
    data = load()
    if project is not None:
        data["vercel_project"] = project
    if last_url is not None:
        data["last_url"] = last_url
    _store(data)


def check_vercel_name(name: str) -> str:
    name = (name or "").strip().lower()
    if not VERCEL_NAME_RE.match(name) or "---" in name:
        raise ValueError("Vercel project name: lowercase letters, numbers, '.', '_' or '-', up to 100 characters, "
                         "e.g. retail-analytics-showcase.")
    return name


# ---------- images (landing volume, _showcase folder) ----------
def _image_dir() -> str:
    return f"{get_settings().landing_volume_path}/_showcase"


def _image_type(data: bytes) -> str:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    raise ValueError("Images must be PNG, JPG or WebP.")


def add_image(data: bytes, kind: str, caption: str, auto_key: str = "") -> dict:
    """auto_key marks a picture captured from the app (the pipeline, or one dashboard): a new capture with the
    same key replaces the old one instead of adding a copy."""
    auto_key = (auto_key or "").strip().lower()
    if auto_key and not AUTO_KEY_RE.match(auto_key):
        raise ValueError("auto_key must be 'pipeline' or 'dashboard:<name>'.")
    if kind not in IMAGE_KINDS:
        raise ValueError(f"Image kind must be one of: {', '.join(IMAGE_KINDS)}.")
    if not data:
        raise ValueError("The image is empty.")
    if len(data) > MAX_IMAGE_BYTES:
        raise ValueError("Images can be at most 3 MB. Crop or compress it first.")
    ext = _image_type(data)
    store = load()
    replaced = [i for i in store["images"] if auto_key and i.get("auto_key") == auto_key]
    if len(store["images"]) - len(replaced) >= MAX_IMAGES:
        raise ValueError(f"Up to {MAX_IMAGES} images. Delete one first.")
    image = {"id": uuid.uuid4().hex[:12], "kind": kind, "caption": _clean_text(caption, 200, "Caption"),
             "file": "", "size": len(data), **({"auto_key": auto_key} if auto_key else {})}
    image["file"] = f"{image['id']}.{ext}"
    client = databricks_service.get_workspace_client()
    client.files.create_directory(_image_dir())
    client.files.upload(f"{_image_dir()}/{image['file']}", io.BytesIO(data), overwrite=True)
    for old in replaced:  # the new file is stored first, so a failed upload never loses the old picture
        try:
            client.files.delete(f"{_image_dir()}/{old['file']}")
        except Exception:  # noqa: BLE001 - already gone; the entry is replaced either way
            pass
    position = store["images"].index(replaced[0]) if replaced else len(store["images"])
    store["images"] = [i for i in store["images"] if i not in replaced]
    store["images"].insert(min(position, len(store["images"])), image)
    _store(store)
    return image


def _find_image(image_id: str, store: dict | None = None) -> dict:
    for image in (store or load())["images"]:
        if image.get("id") == image_id:
            return image
    raise ValueError("No such image.")


def image_bytes(image: dict) -> bytes:
    path = f"{_image_dir()}/{image['file']}"
    return databricks_service.get_workspace_client().files.download(path).contents.read()


def delete_image(image_id: str) -> dict:
    store = load()
    image = _find_image(image_id, store)
    try:
        databricks_service.get_workspace_client().files.delete(f"{_image_dir()}/{image['file']}")
    except Exception:  # noqa: BLE001 - the file may already be gone; the entry is removed either way
        pass
    store["images"] = [i for i in store["images"] if i.get("id") != image_id]
    _store(store)
    return store


# ---------- facts from the saved configs ----------
def _try(read, default):
    try:
        return read()
    except Exception:  # noqa: BLE001 - a missing table only leaves a section shorter
        return default


def facts() -> dict:
    """Everything the drafts, stats and diagrams need, read once."""
    return {
        "catalog": get_settings().databricks_catalog,
        "lineage": _try(lineage_service.build_lineage, {"nodes": [], "edges": []}),
        "bronze": _try(bronze_service.list_sources, []),
        "silver": _try(silver_service.list_configs, []),
        "gold": _try(gold_service.list_configs, []),
        "dashboards": _try(dashboard_service.list_dashboards, []),
        "silver_tables": _try(gold_service.silver_tables, []),
    }


def stats(f: dict) -> list[dict]:
    nodes = f["lineage"].get("nodes", [])
    count = lambda layer: sum(1 for n in nodes if n["layer"] == layer and not n["details"].get("external"))  # noqa: E731
    checks = sum(len((c.get("config") or {}).get("expectations") or []) for c in f["silver"])
    return [
        {"label": "Sources", "value": count("source") or len(f["bronze"])},
        {"label": "Silver tables", "value": count("silver")},
        {"label": "Gold tables", "value": count("gold")},
        {"label": "Quality checks", "value": checks},
        {"label": "Dashboards", "value": count("dashboard")},
    ]


def _lines(items) -> str:
    return "\n".join(f"- {i}" for i in items)


def drafts(info: dict, f: dict) -> dict:
    """A first version of every section, written from the saved configs. Not saved: the page fills empty boxes."""
    catalog = f["catalog"]
    name = info.get("name") or catalog
    sources = [b["source_name"] for b in f["bronze"]]
    api = {n["name"] for n in f["lineage"].get("nodes", []) if n["layer"] == "source" and n["details"].get("kind") == "api"}
    numbers = {s["label"]: s["value"] for s in stats(f)}
    src_text = ", ".join(sources[:6]) + (" and more" if len(sources) > 6 else "") if sources else "raw files"

    ingestion = [f"{b['source_name']}: {'API pulled by a Databricks notebook' if b['source_name'] in api else str(b.get('file_format') or 'file').upper() + ' files'}"
                 f" land in the {catalog} landing volume and Auto Loader loads them into {b.get('target_table') or 'Bronze'}"
                 for b in f["bronze"]]
    transforms = []
    for c in f["silver"]:
        cfg = c.get("config") or {}
        if cfg.get("custom_sql"):
            transforms.append(f"Silver {c['source_name']}: custom SQL over Bronze")
            continue
        parts = []
        if cfg.get("primary_keys"):
            parts.append(f"de-duplicated on {', '.join(cfg['primary_keys'])}")
        if cfg.get("columns"):
            parts.append(f"{len(cfg['columns'])} column rule(s) (rename, cast, trim, fill)")
        if cfg.get("derived_columns"):
            parts.append(f"{len(cfg['derived_columns'])} derived column(s)")
        transforms.append(f"Silver {c['source_name']}: " + ("; ".join(parts) or "typed copy of Bronze"))
    for g in f["gold"]:
        cfg = g.get("config") or {}
        if cfg.get("custom_sql"):
            transforms.append(f"Gold {g['gold_name']}: custom SQL")
            continue
        base = f"{cfg.get('base_catalog')}.{cfg.get('base')}" if cfg.get("base_catalog") else cfg.get("base")
        text = f"Gold {g['gold_name']}: from {base}"
        for join in gold_service.joins_of(cfg):
            other = f"{join['catalog']}.{join['source']}" if join.get("catalog") else join.get("source")
            text += f", joined with {other} on {join.get('left_key')} = {join.get('right_key')}"
        if cfg.get("group_by"):
            text += f", one row per {', '.join(cfg['group_by'])}"
        measures = [f"{m.get('func')}({m.get('column') or '*'})" for m in cfg.get("measures") or []]
        if measures:
            text += f", calculating {', '.join(measures)}"
        transforms.append(text)
    quality = [f"{c['source_name']}.{e.get('name')}: {e.get('condition')} (on failure: {e.get('action', 'warn')})"
               for c in f["silver"] for e in (c.get("config") or {}).get("expectations") or []]

    return {
        "agenda": f"{name} turns {src_text} into cleaned, tested tables and dashboards on Databricks, "
                  "with every step defined by metadata instead of hand-written pipeline code.",
        "business_problem": f"The data for {name} arrived as {len(sources) or 'several'} separate source(s) with "
                            "inconsistent types, duplicates and missing values. Reporting meant manual clean-up every "
                            "time, and nobody could tell which numbers to trust.",
        "implementation": "Built on DataFlow, a self-service medallion framework: a React frontend and a FastAPI "
                          "backend write configs to Unity Catalog, and one Databricks pipeline reads those configs to "
                          "build Bronze, Silver and Gold. No credentials ever reach the browser.",
        "how_it_works": _lines(["Upload a file or connect an API; it lands in a Unity Catalog volume",
                                "Bronze loads every new file with Auto Loader and adds audit columns",
                                "Silver applies the saved cleaning rules and quality checks",
                                "Gold builds business summaries from Silver",
                                "Dashboards and the AI assistant read Gold"]),
        "key_features": _lines(["Metadata-driven Bronze, Silver and Gold: no pipeline code per source",
                                "Dry run before every save",
                                "Data quality checks with warn, drop or quarantine, and history per run",
                                "Interactive lineage from file to dashboard",
                                "AI suggestions that are validated before anything is saved",
                                "Scheduled runs and alerts"]),
        "architecture": f"Medallion architecture in the Unity Catalog `{catalog}`: landing volume, then Bronze "
                        "(raw), Silver (clean) and Gold (business) schemas, plus a metadata schema holding every "
                        "saved config. A FastAPI backend talks to Databricks; the React app only talks to the backend.",
        "data_ingestion": _lines(ingestion) if ingestion else "",
        "transformations": _lines(transforms) if transforms else "",
        "data_quality": _lines(quality) if quality else "",
        "implementation_details": _lines(["Frontend: React, Vite, Tailwind CSS, Recharts",
                                          "Backend: FastAPI, pydantic, Databricks SDK and SQL connector",
                                          "Databricks Free Edition: Unity Catalog, Lakeflow pipeline, SQL warehouse",
                                          "CI on GitHub Actions; backend on Render, frontend on Vercel"]),
        "phases": _lines(["Ingest: land the sources and load Bronze",
                          "Clean: Silver rules and quality checks",
                          "Model: Gold summaries",
                          "Present: dashboards and this showcase"]),
        "project_structure": _lines([f"{catalog}.bronze: {numbers['Sources']} raw table(s)",
                                     f"{catalog}.silver: {numbers['Silver tables']} clean table(s)",
                                     f"{catalog}.gold: {numbers['Gold tables']} business table(s)",
                                     f"{catalog}.metadata: the saved configs that drive the pipeline"]),
        "in_scope": _lines(["Batch ingestion of files and APIs", "Cleaning, de-duplication and quality checks",
                            "Business summaries and dashboards"]),
        "out_of_scope": _lines(["Real-time streaming", "Machine learning models", "Paid Databricks features"]),
        "assumptions": _lines(["Databricks Free Edition limits are enough for this data volume",
                               "Sources keep the same columns between loads"]),
        "security_notes": _lines(["Databricks credentials stay on the backend, never in the browser",
                                  "API keys and tokens live in a Databricks secret scope",
                                  "The AI assistant runs read-only SELECT queries with a timeout and row limit"]),
        "future_improvements": _lines(["More source connectors", "Alerts by email or chat",
                                       "Data contracts between projects"]),
    }


# ---------- diagrams (Mermaid text) ----------
def _ident(text: str) -> str:
    return re.sub(r"[^A-Za-z0-9_]", "_", str(text))[:60] or "x"


def _label(text: str) -> str:
    return str(text).replace('"', "'").replace("\n", " ")[:60]


LAYER_TITLES = {"source": "Sources", "bronze": "Bronze", "silver": "Silver", "gold": "Gold", "dashboard": "Dashboards"}


def pipeline_diagram(f: dict) -> str:
    lineage = f["lineage"]
    nodes = lineage.get("nodes", [])
    if not nodes:
        return ""
    ids = {n["id"]: f"n{i}" for i, n in enumerate(nodes)}
    out = ["flowchart LR"]
    for layer, title in LAYER_TITLES.items():
        members = [n for n in nodes if n["layer"] == layer]
        if not members:
            continue
        out.append(f'  subgraph {layer}_layer["{title}"]')
        for n in members:
            extra = f" ({n['details'].get('catalog')})" if n["details"].get("external") else ""
            out.append(f'    {ids[n["id"]]}["{_label(n["name"] + extra)}"]:::{layer}')
        out.append("  end")
    for e in lineage.get("edges", []):
        if e["from"] in ids and e["to"] in ids:
            out.append(f"  {ids[e['from']]} --> {ids[e['to']]}")
    out += ["  classDef source fill:#f1f5f9,stroke:#64748b", "  classDef bronze fill:#fef3c7,stroke:#b45309",
            "  classDef silver fill:#e2e8f0,stroke:#475569", "  classDef gold fill:#fef9c3,stroke:#ca8a04",
            "  classDef dashboard fill:#e0e7ff,stroke:#4f46e5"]
    out += [f"  style {layer}_layer fill:transparent,stroke:#cbd5e1" for layer in LAYER_TITLES
            if any(n["layer"] == layer for n in nodes)]
    return "\n".join(out)


def model_diagram(f: dict) -> str:
    columns = {t["name"]: t.get("columns") or [] for t in f["silver_tables"]}
    entities: dict[str, list[str]] = {}
    links: list[str] = []

    def silver(name: str, catalog: str | None = None) -> str:
        entity = _ident(f"SILVER_{catalog}_{name}" if catalog else f"SILVER_{name}")
        if entity not in entities:
            cols = [] if catalog else columns.get(name, [])
            entities[entity] = [f"{_ident(c.get('type', 'string').split('(')[0])} {_ident(c['name'])}"
                                for c in cols if not str(c["name"]).startswith("_")][:12]
        return entity

    for g in f["gold"]:
        cfg = g.get("config") or {}
        gold = _ident(f"GOLD_{g['gold_name']}")
        attrs = [f"dimension {_ident(c)}" for c in cfg.get("group_by") or []]
        attrs += [f"measure {_ident(m.get('name'))}" for m in cfg.get("measures") or []]
        entities[gold] = attrs[:12]
        if cfg.get("base") and not cfg.get("custom_sql"):
            base = silver(cfg["base"], cfg.get("base_catalog"))
            links.append(f'  {base} ||--o{{ {gold} : "summarised into"')
            used = [base]  # entity of the base table, then of each join, so a key can point at an earlier join
            for join in gold_service.joins_of(cfg):
                if not join.get("source"):
                    continue
                other = silver(join["source"], join.get("catalog"))
                left = used[min(int(join.get("left_table") or 0), len(used) - 1)]
                links.append(f'  {left} }}o--o| {other} : "{_label(join.get("left_key"))} = {_label(join.get("right_key"))}"')
                links.append(f'  {other} ||--o{{ {gold} : "joined into"')
                used.append(other)
        else:
            for source in sorted(lineage_service.gold_inputs(cfg)):
                catalog, _, name = source.rpartition(".")
                links.append(f'  {silver(name, catalog or None)} ||--o{{ {gold} : "feeds"')
    if not f["gold"]:
        for name in columns:
            silver(name)
    if not entities:
        return ""
    out = ["erDiagram"]
    for entity, attrs in entities.items():
        if attrs:
            out.append(f"  {entity} {{")
            out += [f"    {a}" for a in attrs]
            out.append("  }")
        else:
            out.append(f"  {entity} {{\n    table name\n  }}")
    return "\n".join(out + links)
