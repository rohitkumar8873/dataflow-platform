# DataFlow — Self-Service Data Engineering Platform

DataFlow is a **metadata-driven ingestion and transformation framework** with a web UI. A user uploads a file, and DataFlow takes it through a **Bronze → Silver → Gold** medallion pipeline on **Databricks**, then lets them explore the results with **dashboards** and an **AI data assistant**. No code changes are needed to add a new source: everything is driven by configuration tables.

**Live demo:** https://dataflow-platform-sdgv.vercel.app (password protected)
**API:** https://dataflow-platform.onrender.com/api/health

---

## What it is used for
- Let analysts **onboard a new dataset in minutes**: upload a CSV/JSON/XLSX/Parquet file, register it, and it lands in Bronze.
- **Clean data without code**: choose columns, types, de-duplication and data-quality checks (warn / drop / quarantine) in Silver.
- **Build business tables** (group-by, measures, filters) in Gold.
- **Visualise** Gold tables in saved dashboards (KPI, bar, line, pie, table).
- **Ask questions in plain English**. The AI writes SQL, the backend validates it (read-only), runs it, and shows the SQL.
- **Monitor** every pipeline run: status, duration, rows written, quarantined rows and expectation results.

## Architecture
```
Browser
  │  HTTPS
  ▼
Vercel ── React 19 + Vite + Tailwind (static SPA)
  │  HTTPS + Bearer token          (only VITE_API_BASE_URL is public)
  ▼
Render ── FastAPI backend
  │  - auth (single password, signed expiring tokens)
  │  - services: uploads, sources, bronze, silver, gold, dashboards, ai, monitoring
  │  - SQL guard (sqlglot): SELECT-only, allowed schemas, row limit, timeout
  │  secrets: DATABRICKS_*, APP_PASSWORD, AUTH_SECRET  (backend env only)
  ▼
Databricks Free Edition (Unity Catalog: `dataflow`)
  landing.raw_files (Volume) ──Auto Loader──> bronze.* ──rules──> silver.* (+ *_quarantine)
                                                         └──aggregations──> gold.*
  metadata.* (config tables: uploads, bronze_sources, silver_configs, gold_configs, dashboards)
  Lakeflow pipeline `dataflow_bronze` builds Bronze, Silver and Gold from the metadata tables
  SQL warehouse (2X-Small serverless) for queries; Model Serving (Llama 4 Maverick) for AI

GitHub (public) ──push──> GitHub Actions CI (pytest · ESLint · Vitest · build)
                ──push──> Vercel and Render auto-deploy
```

**Key design ideas**
- **Metadata-driven:** source names, schemas and transformation rules live in config tables, never in code.
- **Secrets stay on the backend:** React never sees Databricks credentials.
- **Safe AI:** AI-generated SQL is parsed and checked. Only a single `SELECT` on Silver/Gold is allowed, with row limits and timeouts.
- **Dry run first:** Silver and Gold changes can be previewed before they are saved.

## Tech stack
| Layer | Tools |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS v4, Axios, Recharts, Vitest, ESLint |
| Backend | Python 3.13, FastAPI, Pydantic Settings, databricks-sdk, databricks-sql-connector, sqlglot, pytest |
| Data | Databricks Free Edition, Unity Catalog, Lakeflow Declarative Pipelines, Auto Loader, Delta Lake |
| AI | Databricks Model Serving (`databricks-llama-4-maverick`) |
| DevOps | GitHub, GitHub Actions, Render (backend), Vercel (frontend) |

## Scope
### In scope
- File upload (CSV, JSON, XLSX, Parquet) to a Unity Catalog volume, with preview.
- Bronze ingestion with Auto Loader for any registered source.
- Silver: column selection, renames, type casts, de-duplication, filters, data-quality checks with quarantine.
- Gold: group-by and measures (sum, avg, count, count_distinct, min, max) with filters and a dry run.
- Dashboard builder with saved dashboards that always re-query Gold.
- An AI assistant over Silver/Gold tables with a read-only SQL guard.
- Pipeline monitoring from the pipeline event log.
- Single-password login, CI, and free-tier deployment.

### Out of scope (current version)
- Multiple users, roles, or per-user permissions.
- Streaming / real-time sources, CDC, and database connectors.
- Scheduling (pipelines run on demand).
- Writing data back to source systems.
- Production SLAs: free tiers sleep, and there are cold starts.

## Assumptions
- One Databricks workspace (Free Edition) with a SQL warehouse and the `dataflow` catalog created by the setup steps.
- Uploaded files are small to medium (the default limit is 50 MB) and have a header row.
- One person operates the deployed app, protected by one shared password.
- Free tiers (Databricks Free Edition, Render Free, Vercel Hobby, GitHub Actions on public repos) are used for learning and demos. They can change or be withdrawn at any time.
- Data used in the demo is synthetic. Do not upload personal or confidential data.

## Future scope (Phase 13 plan)
- Run the pipeline directly from the Silver and Gold pages.
- A guest mode to explore the app read-only without logging in.
- A custom SQL step in Silver/Gold (validated SELECT, dry run, applied on every pipeline run).
- Connect your own Databricks workspace, with a guide to generating a token and one-click workspace setup.
- AI over an uploaded file, plus AI-suggested pipeline configs that you review before saving.
- An API source connector (credentials stored in Databricks secrets).
- Automatic Databricks Asset Bundle (DAB) generation from the metadata.
- GitHub Actions CD: validate the bundle on a pull request, deploy on a push to `main`.
- "Download project" zip, and "Deploy to my GitHub" (create repo, commit, set secrets, trigger the Action).
- Later ideas: scheduling, alerts on failed runs or quality drops, lazy-loaded pages for a smaller bundle, and multi-user accounts.

## Run locally
```bash
# Backend
cd backend
python3 -m venv venv && source venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env        # fill in DATABRICKS_HOST / DATABRICKS_TOKEN / DATABRICKS_WAREHOUSE_ID
uvicorn app.main:app --reload --port 8000

# Frontend (new terminal)
cd frontend
npm ci
npm run dev                 # http://localhost:5173
```
Leave `APP_PASSWORD` empty locally, which switches login off.

## Tests
```bash
./scripts/check.sh          # pytest + ESLint + Vitest + production build
cd backend && pytest -m integration   # optional live Databricks tests
```

## Security notes
- Never commit `backend/.env`. Only `.env.example` files are tracked.
- Databricks credentials, `APP_PASSWORD` and `AUTH_SECRET` live only in Render's environment variables.
- The only frontend variable is the public backend URL.
- CORS allows only the local dev URL and the Vercel production URL.

## Project structure
```
backend/   FastAPI app (app/core, app/routers, app/services), tests/
frontend/  React app (src/pages, src/components, src/services, src/utils)
scripts/   check.sh and exploration scripts
sample_data/  small synthetic CSV files
.github/workflows/ci.yml
```
