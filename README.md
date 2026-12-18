# DataFlow — Self-Service Data Engineering Platform

DataFlow is a **metadata-driven ingestion and transformation framework** with a web UI. You bring data from a file, an API or a database, and DataFlow takes it through a **Bronze → Silver → Gold** medallion pipeline on **Databricks**, then lets you explore the results with **dashboards**, an **AI data assistant** and a public **showcase website**. No code changes are needed to add a new source: everything is driven by configuration tables.

**Live demo:** https://dataflow-platform-sdgv.vercel.app (password protected; **Explore as guest** is read-only)
**API:** https://dataflow-platform.onrender.com/api/health
**In-app help:** [How to use DataFlow](https://dataflow-platform-sdgv.vercel.app/guide) · [About DataFlow](https://dataflow-platform-sdgv.vercel.app/about) (both open before login)

**Contents:** [About DataFlow](#about-dataflow) · [How to use DataFlow](#how-to-use-dataflow) · [How to connect everything](#how-to-connect-everything) · [Architecture](#architecture) · [Phases](#phases-at-a-glance) · [Run locally](#run-locally) · [Tests](#tests) · [Security notes](#security-notes)

---

## About DataFlow

DataFlow is for analysts and data engineers who need a new dataset cleaned, modelled and on a dashboard without writing a new pipeline each time. Every source, cleaning rule, quality check, Gold table and chart is a row in a metadata table, and one Lakeflow pipeline builds all of it. The web app writes those rows for you, checks them against the real data first (dry run), and keeps every Databricks credential on the backend.

### What it is used for
- **Onboard a new dataset in minutes:** upload a CSV, JSON, Excel or Parquet file, pull any JSON API, or pull a table from PostgreSQL, MySQL, MariaDB or SQL Server. It lands in Bronze.
- **Clean data without code:** column rules, types, de-duplication and data-quality checks (warn / drop / quarantine) in Silver, with suggestions from a data profile or AI.
- **Build business tables** (group-by, measures, filters, joins across catalogs) in Gold.
- **Visualise** Gold tables in saved dashboards (KPI, bar, line, pie, table), share read-only links, or embed Databricks AI/BI dashboards.
- **Ask questions in plain English.** The AI writes SQL, the backend checks it is read-only, runs it, and shows the SQL.
- **Run it on a schedule and watch it:** pipeline monitoring, data quality history, lineage, alerts and failure emails.
- **Show the project:** a generated website with diagrams, live dashboards and an "Ask the data" box, deployed to your own Vercel account.
- **AI Pipeline Builder:** one file, or several related files at once, become Bronze, Silver, Gold and a dashboard from one AI plan and one click.

## How to use DataFlow

The same steps, with screenshots, are in the app at `/guide`.

1. **Sign in.** Use the admin password for full access, **Explore as guest (read-only)** to look around, or **Connect your own Databricks** to run everything on your own free workspace.
2. **Set up the workspace (once).** **Settings → Workspace setup** creates the catalog, the `landing`, `bronze`, `silver`, `gold` and `metadata` schemas, the landing volume and the metadata tables, and deploys the pipeline. Give the project a name when asked.
3. **Bring in data**, one of three ways:
   - **File:** **File Upload** → drop one or more files → check each source name, the preview and the data profile → **Upload**.
   - **API:** **Data Sources → Add data from an API** → paste an HTTPS URL → **Find records with AI** → **Run in Databricks**. Save it for scheduled refresh if you want it kept up to date.
   - **Database:** **Data Sources → Add data from a database** → enter the connection → **Connect and list tables** → pick a table → **Save and pull now**.
4. **Bronze.** **Bronze Layer** → register the source → **Run pipeline**. The raw table appears with audit columns.
5. **Silver.** **Silver Layer** → add rules, keys and checks (or **Use file profile** / **✨ Suggest with AI**) → **Dry run** → **Save** → run the pipeline.
6. **Gold.** **Gold Layer** → group-by columns, measures, filters and joins → **Dry run** → **Save** → run the pipeline.
7. **Use the data.** Build charts in **Dashboard Builder**, ask questions in **AI Data Assistant**, or embed Databricks dashboards in **BI Dashboards**. Or skip steps 4 to 7: **AI Pipeline Builder** does them from one file or several.
8. **Keep it running.** **Pipeline Monitoring → Schedule** runs the pipeline every few hours, daily or weekly. **Data Quality**, **Data Lineage** and **Alerts** show what changed and what broke.
9. **Share it.** Share a dashboard link, **Settings → Export** or **Push to GitHub**, and publish the **Showcase site** to Vercel.

## How to connect everything

Every connection, where its secret lives, and the phase that added it. Secrets never go in the frontend or in Git.

| Connect to | What you need | Where it goes | Phase |
|---|---|---|---|
| Databricks (main workspace) | Workspace URL, personal access token, SQL warehouse ID | `DATABRICKS_HOST`, `DATABRICKS_TOKEN`, `DATABRICKS_WAREHOUSE_ID` in `backend/.env` (locally) or Render's environment | 3 |
| Your own Databricks (visitor) | The same three values, typed on the login page | Only in the visitor's encrypted session token (up to 8 hours). Needs `ALLOW_CONNECT=true` | 13 |
| Frontend → backend | The backend URL | `VITE_API_BASE_URL` in `frontend/.env` or Vercel's environment | 2, 11 |
| Login | Admin password and a signing secret | `APP_PASSWORD`, `AUTH_SECRET` (32+ characters) on Render; `ALLOW_GUEST=true` for guests | 12, 13 |
| Render (backend host) | A Web Service from this repo, root `backend` | Same variables as `backend/.env`; add the Vercel URL to `CORS_ORIGINS` | 11 |
| Vercel (frontend host) | A project from this repo, root `frontend` | Only `VITE_API_BASE_URL` | 11 |
| CD (GitHub Actions) | Render deploy hook URL, Databricks host and token | Repo secrets `RENDER_DEPLOY_HOOK_URL`, `DATABRICKS_HOST`, `DATABRICKS_TOKEN` | 13 |
| AI model | A Databricks Model Serving endpoint | `AI_MODEL_ENDPOINT` (default `databricks-llama-4-maverick`) | 9 |
| HTTPS APIs | The URL and, if needed, an API key | Key typed on Data Sources, saved in the Databricks secret scope `dataflow` | 13, 24, 27 |
| Databases | Host, port, database and a read-only login | Typed on Data Sources; login saved in the secret scope as `db_<catalog>_<source>` | 39 |
| Scheduled database pulls | One long random value | `CRON_SECRET` on Render; `DATAFLOW_API_URL` and `DATAFLOW_CRON_SECRET` in GitHub Actions secrets | 39 |
| GitHub push (export) | Fine-grained token, Contents: Read and write on one repo | Typed in Settings, saved in the secret scope | 13 |
| Vercel (showcase site) | A Vercel token | Typed on Showcase site, saved in the secret scope | 32 |
| Showcase "Ask the data" / live dashboards | Nothing extra; a site key is made for you | Key in the secret scope; optional `PUBLIC_API_URL` on Render | 35, 37 |
| Databricks AI/BI embedding | Service principal client ID and OAuth secret | Typed on BI Dashboards; secret in the secret scope | 38 |
| Another catalog (cross-catalog Gold) | `USE CATALOG`, `USE SCHEMA`, `SELECT` on its `silver` schema | Granted in Databricks Catalog Explorer | 31 |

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
  │  - services: uploads, sources, bronze, silver, gold, dashboards, ai, monitoring, api_sources, export, github
  │  - SQL guard (sqlglot): SELECT-only, allowed schemas, row limit, timeout
  │  secrets: DATABRICKS_*, APP_PASSWORD, AUTH_SECRET  (backend env only)
  ▼
Databricks Free Edition (Unity Catalog: `dataflow`)
  landing.raw_files (Volume) ──Auto Loader──> bronze.* ──rules──> silver.* (+ *_quarantine)
                                                         └──aggregations──> gold.*
  metadata.* (config tables: uploads, bronze_sources, silver_configs, gold_configs, dashboards)
  Lakeflow pipeline `dataflow_medallion` builds Bronze, Silver and Gold from the metadata tables
  SQL warehouse (2X-Small serverless) for queries; Model Serving (Llama 4 Maverick) for AI

GitHub (public) ──push──> GitHub Actions CI (pytest · ESLint · Vitest · build)
                          └─ CI green on main ──> GitHub Actions CD (Render deploy hook · databricks bundle deploy)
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
- Guest (read-only) and connect-your-own-workspace logins.
- AI-suggested Silver/Gold configs, and AI questions scoped to one table.
- An HTTPS API source connector with keys in Databricks secrets.
- A read-only SQL Editor over every catalog the login can read, with a catalog browser, tabs, history, saved queries, CSV and quick charts.
- Database connectors (PostgreSQL, MySQL, MariaDB, SQL Server): read-only pulls of a table into the landing volume and Bronze, by hand or on a schedule, with logins in Databricks secrets.
- Databricks Asset Bundle and full project export, push to GitHub, and CD with GitHub Actions.
- AI Pipeline Builder: one or more files (CSV, Excel, JSON or Parquet) become Bronze, Silver, Gold and a dashboard from one AI plan and one Build click.

### Out of scope (current version)
- Full multi-user accounts with saved per-user permissions (today there are admin, guest and connect-your-own-workspace logins).
- Streaming / real-time sources and CDC (database connectors pull in batches, at most hourly).
- Writing data back to source systems.
- Production SLAs: free tiers sleep, and there are cold starts.

## Assumptions
- One Databricks workspace (Free Edition) with a SQL warehouse and the `dataflow` catalog created by the setup steps.
- Uploaded files are small to medium (the default limit is 50 MB) and have a header row.
- One person operates the deployed app, protected by one shared password.
- Free tiers (Databricks Free Edition, Render Free, Vercel Hobby, GitHub Actions on public repos) are used for learning and demos. They can change or be withdrawn at any time.
- Data used in the demo is synthetic. Do not upload personal or confidential data.

## Phases at a glance

| Phase | What it added |
|---|---|
| 1 | Project setup, architecture and the plan |
| 2 | App shell: React frontend, FastAPI backend, Overview page |
| 3 | Databricks setup: catalog, schemas, landing volume, metadata tables; Settings page |
| 4 | File upload with preview, and the Data Sources page |
| 5 | Bronze: Auto Loader ingestion driven by metadata |
| 6 | Silver: cleaning rules, de-duplication and quality checks with quarantine |
| 7 | Gold: business tables from group-by and measures |
| 8 | Dashboard builder |
| 9 | AI data assistant with a read-only SQL guard |
| 10 | Pipeline monitoring |
| 11 | Tests, CI and free-tier deployment (Render and Vercel) |
| 12 | Login and security hardening |
| 13 | Guest and connect logins, AI-suggested configs, API connector, bundle and project export, push to GitHub, CD, in-app guide |
| 14 | AI Pipeline Builder: one file to a whole pipeline |
| 15 | About page, Excel and JSON Lines uploads, one pipeline file per layer |
| 16 | Interactive data lineage |
| 17 | Data profiling on upload |
| 18 | Data quality history |
| 19 | Scheduling from the UI |
| 20 | About page and guide updated for lineage, profiling, quality and scheduling |
| 21 | Guide steps for data profile, data quality, lineage and scheduling |
| 22 | Alerts and stopping a run |
| 23 | Dashboard sharing and export |
| 24 | Any API to a table, with AI and a Databricks notebook |
| 25 | Delete a source |
| 26 | Guide: which API button to use, free test APIs, 429 help |
| 27 | Scheduled API refresh and an API help panel |
| 28 | AI fix for failing checks |
| 29 | Delete Silver rules and Gold tables |
| 30 | Project name on first visit |
| 31 | Cross-catalog Gold: several joins, each from any catalog |
| 32 | Showcase website: download it or deploy it to your own Vercel account |
| 33 | Delete on every layer: one uploaded file, a Bronze source |
| 34 | Capture dashboard and pipeline pictures for the showcase site |
| 35 | "Ask the data" box on the showcase site |
| 37 | Live dashboards on the showcase site |
| 38 | Databricks AI/BI dashboards, live in the app and on the site |
| 39 | Database connectors: PostgreSQL, MySQL, MariaDB, SQL Server |
| 41 | Several files at once on File Upload and the AI Pipeline Builder |

Each phase below ends with **How to use** (what to click) and **How to connect** (what it needs, and where the secret goes). There is no Phase 36.

## Phase 1: project setup and plan

- Picked a free-tier stack: Databricks Free Edition for data and AI, FastAPI on Render, React on Vercel, GitHub Actions for CI.
- Wrote down the scope, the assumptions and the security rules: credentials only on the backend, nothing hardcoded (source names, schemas and rules all come from config), and read-only AI SQL.
- Set up the repository, the Python virtual environment and the Node project.

**How to use:** Read this README and `/about` for the plan, scope and assumptions. Nothing to click yet.

**How to connect:** Create the free accounts you will need later: Databricks Free Edition, GitHub, and (only to deploy) Render and Vercel. Clone the repo with `git clone https://github.com/rohitkumar8873/dataflow-platform.git`.

## Phase 2: app shell and Overview

- FastAPI backend with settings from environment variables, a health route and clear error responses.
- React 19 + Vite + Tailwind frontend with a sidebar, one page per step, and an Axios client that only knows the backend URL.
- Overview page with the state of each layer.

**How to use:** Start the backend and frontend (see [Run locally](#run-locally)), open http://localhost:5173 and use the sidebar. The Overview page shows each layer's state.

**How to connect:** The frontend reaches the backend through `VITE_API_BASE_URL` in `frontend/.env` (default `http://localhost:8000`). Check the backend with `GET /api/health`.

## Phase 3: Databricks setup and Settings

- One setup service creates the `dataflow` catalog, the landing, bronze, silver, gold and metadata schemas, the `raw_files` volume and the metadata config tables. Every statement uses `IF NOT EXISTS`, so it is safe to run again.
- Settings page: connection status, catalogs (list, create and pick one per request), and the setup button.

**How to use:** Open **Settings**, check that the connection is green, pick or create a catalog, then click **Workspace setup**. It is safe to run again.

**How to connect:** In `backend/.env` set `DATABRICKS_HOST` (workspace URL up to `.com`), `DATABRICKS_TOKEN` (profile → Settings → Developer → Access tokens) and `DATABRICKS_WAREHOUSE_ID` (SQL Warehouses → your warehouse → Connection details, the last part of the HTTP path). Restart the backend after changing it.

## Phase 4: file upload and data sources

- File Upload page: CSV, JSON, Excel and Parquet with a preview, stored in the landing volume as `<source>/YYYY/MM/DD/<time>_<file>`.
- Every upload is logged in `metadata.file_uploads`. The Data Sources page lists each source with its files, size and columns.

**How to use:** **File Upload**: pick a source name, drop a CSV, JSON, Excel or Parquet file, check the preview and click **Upload file**. **Data Sources** then lists the source with its files and columns.

**How to connect:** No new connection. Files go to the landing volume through the Databricks connection from Phase 3. The size limit is `UPLOAD_MAX_MB` (50 MB).

## Phase 5: Bronze

- A source is registered in `metadata.bronze_sources`. The Lakeflow pipeline reads that table and creates one Bronze table per source with Auto Loader, plus audit columns such as `_ingested_at` and the source file.
- Bronze page: register, enable or disable a source, run the pipeline and see row counts.

**How to use:** **Bronze Layer**: register the uploaded source, keep it enabled, click **Run pipeline**, then refresh to see the row count.

**How to connect:** Uses the Lakeflow pipeline `dataflow_medallion`, which Workspace setup deploys. Your Databricks user needs permission to run serverless pipelines (Free Edition has it).

## Phase 6: Silver

- Rule editor per source: trim, upper/lower case, value maps, type casts with date formats, fill nulls, rename and drop, derived columns, a row filter and an optional checked custom SQL step.
- De-duplication on primary keys, keeping the newest row.
- Quality checks (expectations) with warn, drop or quarantine; quarantined rows go to `<source>_quarantine`.
- Dry run on the real Bronze table before saving. Rules are compiled to SQL by the backend and stored as JSON in `metadata.silver_configs`.

**How to use:** **Silver Layer**: choose a source, add column rules, keys and quality checks, click **Dry run** to see the result on the real Bronze table, then **Save** and run the pipeline.

**How to connect:** No new connection. The dry run uses the SQL warehouse; the saved rules go to `metadata.silver_configs`.

## Phase 7: Gold

- Business tables from a Silver table: group-by columns, measures (sum, avg, count, count_distinct, min, max), filters and joins, with a dry run first.
- Stored in `metadata.gold_configs` and built by the same pipeline.

**How to use:** **Gold Layer**: pick a Silver table, choose group-by columns, measures, filters and an optional join, **Dry run**, then **Save** and run the pipeline.

**How to connect:** No new connection. Same SQL warehouse and pipeline.

## Phase 8: dashboard builder

- Charts on Gold tables: KPI, bar, line, pie and table. Dashboards are saved in `metadata.dashboards` and always re-query Gold, so they stay current.

**How to use:** **Dashboard Builder**: pick a Gold table, add KPI, bar, line, pie or table charts, then **Save dashboard**. Open it again any time to see current data.

**How to connect:** No new connection. Charts query Gold on the SQL warehouse.

## Phase 9: AI data assistant

- Ask questions in plain English. The model (Databricks Model Serving, Llama 4 Maverick) writes SQL; the backend parses it with sqlglot and allows only one `SELECT` on Silver and Gold, with a row limit and a timeout. The page shows the SQL next to the answer.

**How to use:** **AI Data Assistant**: type a question such as "revenue by city". The answer comes with the SQL that produced it.

**How to connect:** Uses the Databricks Model Serving endpoint in `AI_MODEL_ENDPOINT` (default `databricks-llama-4-maverick`, available on Free Edition). No API key outside Databricks is needed.

## Phase 10: pipeline monitoring

- Run history from the pipelines API, and rows written, quarantined rows and check results from the pipeline event log. Finished runs are cached so they cost no warehouse time again.

**How to use:** **Pipeline Monitoring**: pick a run to see its status, duration, rows written, quarantined rows and check results.

**How to connect:** No new connection. Reads the pipelines API and the pipeline event log.

## Phase 11: tests, CI and deployment

- pytest for the backend, Vitest and ESLint for the frontend, and `scripts/check.sh` to run everything.
- GitHub Actions CI on every push. Backend on Render and frontend on Vercel, both free tiers, with the Databricks credentials only in Render's environment.

**How to use:** Run `./scripts/check.sh` before every push. CI runs the same checks on GitHub.

**How to connect:** **Render (backend):** new Web Service from the repo, root `backend`, the same variables as `backend/.env`. **Vercel (frontend):** new project, root `frontend`, only `VITE_API_BASE_URL` = your Render URL. Then add the Vercel URL to `CORS_ORIGINS` on Render.

## Phase 12: login and security

- One admin password with signed, expiring tokens. Login is off locally when `APP_PASSWORD` is empty.
- CORS limited to the local and Vercel URLs, secrets typed as `SecretStr`, and friendly errors that never leak credentials.

**How to use:** Open the app and sign in with the admin password. Locally, leave `APP_PASSWORD` empty to skip login.

**How to connect:** On Render set `APP_PASSWORD` (the admin password) and `AUTH_SECRET` (32+ random characters, for example `python3 -c "import secrets; print(secrets.token_urlsafe(48))"`). `AUTH_TOKEN_HOURS` sets how long a login lasts.

## Phase 13: logins, AI suggestions, API connector, export and CD

- **Guest and connect logins:** explore the app read-only as a guest, or connect your own Databricks workspace. Your credentials are sealed in your session token on the backend and never reach React.
- **AI-suggested configs:** "✨ Suggest with AI" on the Silver and Gold pages proposes a config and shows the SQL it compiles to. Nothing is saved until you review it.
- **Ask about one table:** the AI assistant can be scoped to a single table. A query that touches any other table is refused.
- **API source connector:** fetch JSON from an HTTPS API into Bronze landing. API keys are kept in the Databricks secret scope `dataflow`. Local, private and redirecting URLs are blocked.
- **Databricks Asset Bundle:** Settings → Export downloads a bundle (pipeline + job) generated from the metadata. A copy lives in `bundle/`, and CI fails if it drifts from the real pipeline code.
- **Project export:** one zip with the bundle plus every source, Silver, Gold and dashboard config as JSON.
- **Push to GitHub:** with a fine-grained token (Contents: Read and write on one repo), DataFlow commits the export to a `dataflow-export` branch and gives you a compare link to open a pull request.
- **In-app guide:** `/guide` (also before login) walks through every page with screenshots.
- **CD:** when CI passes on `main`, GitHub Actions calls the Render deploy hook and runs `databricks bundle deploy`. Each job skips itself until its repo secrets (`RENDER_DEPLOY_HOOK_URL`, `DATABRICKS_HOST`, `DATABRICKS_TOKEN`) are set.

**How to use:** Login page: **Explore as guest** or **Connect your own Databricks**. On Silver and Gold use **✨ Suggest with AI**. On Data Sources add an API source. In **Settings → Export** download the bundle or the project zip, or **Push to GitHub**. Open `/guide` for the walkthrough.

**How to connect:** Guest: `ALLOW_GUEST=true`. Own workspace: `ALLOW_CONNECT=true`, then the visitor enters workspace URL, token and warehouse ID. API keys: typed on the page, saved in the Databricks secret scope `dataflow`. GitHub push: a fine-grained token with Contents: Read and write on one repo. CD: GitHub repo secrets `RENDER_DEPLOY_HOOK_URL`, `DATABRICKS_HOST` and `DATABRICKS_TOKEN`.

## Phase 14: AI Pipeline Builder

- **One file to a dashboard:** on the AI Pipeline Builder page, drop a CSV, Excel (.xlsx), JSON or Parquet file and optionally type a goal such as "revenue by city". The AI reads the column names, types and up to 20 sample rows, and returns one plan: Silver cleaning rules, one Gold table and 1 to 4 dashboard charts.
- **Editable plan:** remove any rule with one click, or open "Add or change" for the same editors as the Silver, Gold and Dashboard pages. Edits keep the plan consistent (charts follow Gold changes).
- **One Build click:** stores the file (Excel is converted to CSV, JSON Lines to a JSON array, because Auto Loader reads neither), registers the Bronze source, then runs the pipeline between the Silver, Gold and dashboard saves, because each save is checked against the real table before it. Takes about 3 to 4 minutes. A failed step can be retried without redoing the finished ones.
- **Safe by design:** the plan stores nothing; the AI's answer passes the same pydantic models as the forms; unknown columns and custom SQL from the AI are dropped; the source name must be new and the Gold name always starts with it, so nothing existing is overwritten. Guests can't use it.
- New routes: `POST /api/builder/plan` and `POST /api/builder/land`. Everything else reuses the existing routes.

**How to use:** **AI Pipeline Builder**: drop a file, optionally type a goal, click **Make a plan**, edit the plan, then **Build pipeline and dashboard**. Wait 3 to 4 minutes; retry any failed step.

**How to connect:** No new connection. Uses the Databricks connection and the AI endpoint. Guests can't build.

## Phase 15: one file per layer

- **Three layer files, one pipeline:** `backend/pipelines/bronze_pipeline.py`, `silver_pipeline.py` and `gold_pipeline.py`. Each file only builds its own layer and reads its own metadata table. Databricks reads all three as one pipeline and works out the order (Bronze, then Silver, then Gold).
- **Pipeline folder in the workspace:** every deploy uploads the three files, a `README.md` (how it works, architecture, implementation) and `dashboards/<name>.sql` with the query behind every saved chart. The pipeline's root folder points there, so the Databricks pipeline editor shows all of it.
- **Bundle:** `src/` has the three layer files and `src/dashboards/*.sql`; the bundle's `README.md` explains the pipeline and how to deploy it.
- **Also new:** the File Upload page stores Excel as CSV and JSON Lines as a JSON array, so Bronze can ingest them; the AI Pipeline Builder accepts `.jsonl` and `.ndjson`; a public About page (setup steps for the admin only).

**How to use:** Nothing new to click: every deploy updates the three layer files. Open the pipeline in Databricks to see them, plus `README.md` and `dashboards/*.sql`.

**How to connect:** The files go to `DATABRICKS_WORKSPACE_DIR` (default `/Shared/dataflow`) in your workspace.

## Phase 16: interactive data lineage

- **Data Lineage page** (`/lineage`): a left-to-right map of every source, Bronze, Silver and Gold table and dashboard, built only from the app's metadata tables (nothing hardcoded).
- **Interactive:** hover a box to light up its full upstream and downstream path; click it for details (key columns, checks, Gold SQL, charts), a live row count and sample rows; jump to the layer's page; search by name; hide layers; zoom.
- Gold dependencies come from the form (base and join) and from the tables named in its SQL, so custom-SQL Gold tables are linked too. If one metadata table can't be read, the rest of the graph still shows with a warning.
- New read-only routes: `GET /api/lineage` and `GET /api/lineage/tables/{layer}/{name}` (guests can view).

**How to use:** **Data Lineage**: hover a box to light up its path, click it for details and sample rows, search, hide layers or zoom.

**How to connect:** No new connection. Built from the metadata tables.

## Phase 17: data profiling on upload

- **Data profile on File Upload:** right after a file is chosen, every column gets its type, % filled, distinct count, top values (text), min/avg/max with a hover-able histogram (numbers) or date range (dates), plus file totals: rows, duplicate rows, completeness and a likely key column.
- **Suggested Silver rules, no AI:** extra spaces → trim; the same value in different case → lower/upper; numbers or dates stored as text → cast (with every date format found); a few empty categories → fill with 'Unknown'; negative quantities/prices → a warn check; a filled, unique ID → the key plus a "not null" check. Each one says why, and all pass the same model as the Silver form.
- **Use file profile on Silver:** one click profiles the source's latest landed file and loads the rules into the form. Nothing is saved until you click Save.
- Runs in the backend with pandas on the file itself (no SQL warehouse, so it is fast and free). New routes: `POST /api/uploads/profile` and `GET /api/uploads/sources/{name}/profile`.

**How to use:** **File Upload**: choose a file and read the profile under the preview. On **Silver**, **Use file profile** loads the suggested rules into the form.

**How to connect:** No new connection. Profiling runs in the backend with pandas, so it needs no SQL warehouse.

## Phase 18: data quality history

- **Data Quality page** (`/quality`): how every Silver check did across the last 5, 10 or 25 pipeline runs.
- **Interactive:** pass rate, failing checks, failed and dropped rows for the chosen run (with the change from the run before); a bar per run that you click to go back in time; a check table with each check's action (warn, drop, quarantine), a sparkline across runs, the change and its overall pass rate; search, table filter and "only failing"; click a check for its trend chart and per-run numbers.
- Built on the run summaries Pipeline Monitoring already reads from the event log (and caches), so runs that were already looked at cost no extra warehouse time. Actions come from the saved Silver rules.
- New read-only route: `GET /api/monitoring/quality?limit=10`.

**How to use:** **Data Quality**: pick 5, 10 or 25 runs, click a run bar to go back in time, click a check for its trend.

**How to connect:** No new connection. Uses the run summaries from Pipeline Monitoring.

## Phase 19: scheduling from the UI

- **Schedule card on Pipeline Monitoring:** run the pipeline every 1–12 hours, daily at a time, or weekly on chosen days, in your time zone. It shows the schedule in plain words, the next 3 run times and the latest scheduled runs (with links to Databricks), and has Pause/Resume and Remove (asks first).
- **How:** one Databricks job per catalog, `dataflow_medallion_<catalog> schedule`, with a single pipeline task, a Quartz cron, `max_concurrent_runs=1` and the tag `created_by=dataflow`. Saving deploys the pipeline first, so scheduled runs use the latest code; Silver and Gold rules are read from the metadata tables at run time. Removing the schedule deletes only that job, never the pipeline or tables.
- **Cost:** each scheduled run uses serverless compute. On Free Edition it counts toward the daily usage limit; on a paid workspace it is billed like any pipeline run. The card says so next to the Save button.
- New routes: `GET/PUT/DELETE /api/schedule` and `POST /api/schedule/pause` (guests can only read).

**How to use:** **Pipeline Monitoring → Schedule**: pick hourly, daily or weekly and your time zone, then **Save**. Use **Pause**, **Resume** or **Remove** later.

**How to connect:** Creates a Databricks job `dataflow_medallion_<catalog> schedule` with your token's rights. Scheduled runs use serverless compute from your Free Edition quota.

## Phase 20: About page and guide updates

- The About page and the in-app guide now cover lineage, data profiling, quality history and scheduling.

**How to use:** Open **About DataFlow** and **How to use** in the sidebar.

**How to connect:** No connection. `/about` and `/guide` also open before login.

## Phase 21: guide steps for the new pages

- Step-by-step guide sections with screenshots for the data profile, Data Quality, Data Lineage and the schedule.

**How to use:** Open `/guide` and pick a section from the top menu.

**How to connect:** No connection.

## Phase 22: alerts and stopping a run

- **Alerts page and bell:** one list of what needs attention: the current streak of failed pipeline runs, a failed scheduled job run, a paused schedule or one with no failure email, and Silver checks that started failing, at least doubled (and grew by 5+ rows), or a latest pass rate under 95%. Worked out on request from the run history, the schedule job and the quality history, so nothing is stored. The bell in the header shows the critical and warning count.
- **Failure emails:** the Schedule card takes up to 5 email addresses and saves them as the job's own `email_notifications.on_failure`, so Databricks sends the email. No mail service, SMTP secret or extra cost. Runs started with Run pipeline are covered by the Alerts page, not by email.
- **Stop a running pipeline from any page:** a status bar in the header shows a running pipeline with its state and run time, and Stop (asks first) cancels the active update. Databricks cannot pause a pipeline run; finished tables keep their data and the next run continues from the same checkpoints. Guests do not see Stop. The status check is a REST call (no SQL warehouse): every 5 s while running, every 60 s otherwise, and not while the tab is hidden.
- New routes: `GET /api/alerts` and `POST /api/bronze/pipeline/stop`.

**How to use:** **Alerts** (or the bell) lists what needs attention. Use **Stop** in the header status bar to cancel a running pipeline. Add failure emails on the Schedule card.

**How to connect:** No mail service: Databricks sends the failure email from the schedule job's `email_notifications`.

## Phase 23: dashboard sharing and export

- **Download:** every chart has CSV (the chart's numbers, with the real column names) and PNG (the drawing with its title, and the legend for a pie). Both are made in the browser from rows already loaded, so no extra query runs. CSV cells that look like spreadsheet formulas are written as text (CSV injection).
- **Read-only links:** on a saved dashboard, Share makes a link that works for 1, 7 or 30 days: `/share/<catalog>/<token>`. Anyone with it sees the charts without logging in. The token is random (192 bits) and only its SHA-256 hash is stored, in `<catalog>.metadata.dashboard_shares` (made on first use), so the table never holds a working link and the link is shown once. Links can be revoked one by one, and deleting a dashboard removes its links.
- **What a shared page can do:** only re-run that dashboard's saved, checked chart queries on Gold. The answer has no SQL, and a failed chart shows a plain message, not the error. Unknown, expired and revoked links all get the same 404. Answers are cached for a minute per link to keep warehouse use low.
- **Who can share:** the admin, or anyone when login is off. Guests can't (read-only), and connected workspaces can't, because the backend does not keep their credentials. Set `ALLOW_SHARING=false` to switch every link off.
- New routes: `GET/POST /api/dashboards/{name}/shares`, `DELETE /api/dashboards/{name}/shares/{share_id}`, and the public `GET /api/public/dashboards/{catalog}/{token}`.

**How to use:** On a chart, use **CSV** or **PNG**. On a saved dashboard, click **Share**, pick 1, 7 or 30 days and copy the link (it is shown once).

**How to connect:** Anyone with the link opens `/share/<catalog>/<token>` without logging in. `ALLOW_SHARING=false` switches every link off.

## Phase 24: any API to a table, with AI and a Databricks notebook

- **Finds the records in any JSON:** `api_shape.py` handles a list of records anywhere in the response (`data.items`, `features`) and column-style data, where each field is its own list (Open-Meteo `hourly`: item i of every list is row i). Single values outside the records, such as `latitude`, can be added to every row.
- **AI proposes, code checks:** "Find records with AI" sends the model only the response's structure (keys, types, list sizes and a few short values; never the key or the whole response). The model answers with a plan (layout, path, extra values). The plan is checked against the real response before use, an invalid answer is retried once, and if the AI fails DataFlow's own rules pick the largest record list. No AI-written code runs.
- **`api_to_table` notebook:** "Run in Databricks" writes the notebook to `<workspace dir>/notebooks/api_to_table` (generated from `api_shape.py`, so it turns JSON into rows the same way as the backend) and runs it once on serverless. It fetches the API from Databricks, lands the rows as a CSV in the landing volume, logs it like an upload, registers the source for Bronze and, if "Build tables now" is ticked, starts the pipeline. The page follows the run and links to it. The notebook can also be run by hand from its widgets.
- **Why run it in Databricks:** free APIs often answer HTTP 429 to the backend because Render's free servers share their outgoing address. Databricks calls from its own. Free Edition limits notebooks to some outside sites; a blocked site gets a clear message, and "Fetch on server" stays available.
- **The key stays in the secret scope:** a key typed on the page is saved there first. The notebook reads it with `dbutils.secrets.get`, so it is never in the run's parameters, the notebook or our tables.
- New routes: `POST /api/api-sources/detect`, `POST /api/api-sources/notebook-runs` and `GET /api/api-sources/notebook-runs/{run_id}` (only answers for runs DataFlow started in this catalog). `POST /api/api-sources/fetch` now finds the records itself when the path is empty.

**How to use:** **Data Sources → Add data from an API**: paste an HTTPS URL, click **Find records with AI**, check the rows, then **Run in Databricks** (or **Fetch on server**).

**How to connect:** Type the API key on the page once; it goes to the Databricks secret scope and the notebook reads it with `dbutils.secrets.get`. Free test APIs are listed in the guide.

## Phase 25: delete a source

- **Delete a source:** on Data Sources, open a source and click "Delete source…". `GET /api/sources/{name}/delete-check` shows what would go and what blocks it (Silver rules or a Gold table built on it, or a running pipeline) and changes nothing. `POST /api/sources/{name}/delete` with the name typed again removes the landed files, the upload log rows, the Bronze setup and any saved API key. The pipeline drops the Bronze table on its next run. Guests can't delete.

**How to use:** **Data Sources**: open a source, click **Delete source…**, read the check, type the name and confirm.

**How to connect:** No new connection.

## Phase 26: guide for API sources

- The guide explains which API button to use (Find records with AI, Run in Databricks, Fetch on server), lists free APIs to test with, and adds help for HTTP 429 and "Databricks could not reach".

**How to use:** Open `/guide#api`.

**How to connect:** No connection.

## Phase 27: scheduled API refresh

- **Save an API source:** after "Find records with AI" or a run has worked, "Save for scheduled refresh" keeps the URL, the records plan and the auth header name in `<catalog>.metadata.api_sources` (up to 20). The key is not saved there: it stays in the Databricks secret scope.
- **Refreshed by the schedule:** the per-catalog schedule job (Phase 19) gets one `api_<source>` notebook task per saved source marked "On schedule", chained one after another (Free Edition allows 5 tasks at a time), and then the pipeline task. Each task runs even if the one before failed, so one broken API does not stop the rest or the pipeline. Saving, removing or switching a source updates the job; a custom cron set outside DataFlow is left alone.
- **Only new rows (optional):** pick a column whose values only grow (a time or an id). The notebook lands only rows newer than the last value seen (the watermark, kept in the same table) and lands nothing if there is nothing new. "Reset watermark" loads everything again on the next run.
- **Saved API sources card** on Data Sources: what each source fetches, its watermark and last run, an On schedule switch, Run now (runs the notebook and the pipeline), Reset watermark and Remove (asks first; files and tables stay). Guests only see the list. Deleting a source also forgets its saved settings. The Schedule card on Pipeline Monitoring lists the API sources each run refreshes.
- **Cost:** no money on Free Edition, but each API task uses serverless compute from the daily quota on top of the pipeline.
- **Help on the page:** Data Sources opens with a foldable "How to pull data from an API" panel: the steps, fixes for common problems (429, blocked site, wrong records, 401/403, no new rows, no table) and a link to the full guide (`/guide#api` now opens at that section).
- New routes: `GET /api/api-sources/saved`, `PUT`, `PATCH` and `DELETE /api/api-sources/saved/{name}`, `POST /api/api-sources/saved/{name}/run` and `POST /api/api-sources/saved/{name}/reset-watermark`.

**How to use:** After an API run works, click **Save for scheduled refresh**, optionally pick a **New rows by** column, then manage it on the **Saved API sources** card.

**How to connect:** Saved sources join the Phase 19 schedule job as notebook tasks. Keys stay in the secret scope.

## Phase 28: AI fix for failing checks

- **Suggest a fix with AI** on Data Quality, for any check that failed: the AI gets the check, the Bronze column types, the current rules and up to 8 failing rows (values cut to 60 characters, audit columns left out), and answers with a fix or "the data is bad".
- **AI proposes, code checks:** the new condition goes through the same checks as a typed one; column rules and new derived columns are validated with the Silver models, may only use real columns, may not drop a column and never touch custom SQL. The changed rules are dry-run on the real table, so the page shows the failing rows now and with the fix. An answer that fails any of this is retried once.
- **Apply fix** saves the whole Silver config with the normal Silver save (which dry-runs again). Nothing is saved before that. Guests don't see the button.
- New route: `POST /api/ai/suggest/check-fix` with `source_name` and `check`.

**How to use:** **Data Quality**: on a failing check click **Suggest a fix with AI**, compare the rows before and after, then **Apply fix**.

**How to connect:** No new connection. Uses the AI endpoint and the SQL warehouse.

## Phase 29: delete Silver rules and Gold tables

- **Delete Silver rules…** on the Silver page and **Delete Gold table…** on the Gold page, in two steps like Delete source: a check that changes nothing (`GET .../delete-check`), then the name typed again (`POST .../delete`).
- Only the saved config row is removed. The pipeline drops the table on its next run, because it no longer defines it. Bronze, the landed files and the Silver tables a Gold table reads stay.
- Blocked while something is built on top (a Gold table on that Silver source, a dashboard chart on that Gold table) or while the pipeline runs. So the order to remove a whole source is: dashboard charts, Gold, Silver, then Delete source. Guests don't see the buttons.
- New routes: `GET /api/silver/sources/{name}/delete-check`, `POST /api/silver/sources/{name}/delete`, `GET /api/gold/tables/{name}/delete-check`, `POST /api/gold/tables/{name}/delete`.

**How to use:** **Silver** → **Delete Silver rules…**, **Gold** → **Delete Gold table…**. Order to remove everything: dashboard charts, Gold, Silver, then the source.

**How to connect:** No new connection.

## Phase 30: project name on first visit

- Each catalog is one project. The first time a signed-in user opens a catalog that has no name yet, DataFlow asks for a project name before showing any page. Guests are never asked, and if the name can't be read the app still opens.
- The name shows above every page title. **Settings → Project** changes it and adds an optional one-line tagline (guests see it read-only).
- Stored in `<catalog>.metadata.project_info` (key, value, updated_at), created on first use. Name up to 80 characters, tagline up to 200.
- New routes: `GET /api/project/info`, `PUT /api/project/info`.

**How to use:** Type a project name the first time you open a catalog. Change it or add a tagline in **Settings → Project**.

**How to connect:** No new connection. Stored in `<catalog>.metadata.project_info`.

## Phase 31: cross-catalog Gold

- **Several joins:** a Gold table can join up to 5 Silver tables, each from any catalog. Each join matches on a column of the base table or of an earlier join (for example orders → customers on customer_id → regions on city). Older configs with one `join` still open and run; new ones are saved as a `joins` list.
- **Match ignoring case and spaces** on any join compares `lower(trim(...))` of both keys, so `MUMBAI ` matches `Mumbai`.
- Tables whose Silver rules are saved but not built yet are listed as "not built yet" instead of being hidden, and **reload the table lists** reads them again after a pipeline run.
- On the Gold page the base table and the join table each get a **Catalog** box, so a Gold table in catalog b can read Silver tables built in catalog a (and join tables from two different catalogs). It only appears when you can read other catalogs; guests stay in the demo catalog.
- The saved config keeps `base_catalog` and `join.catalog`; the generated SQL uses full `catalog.silver.table` names, so the existing Gold pipeline runs it unchanged. The job needs read access to the other catalog.
- **Safe deletes across catalogs:** saving records the reader in `<other catalog>.metadata.external_readers`. Delete Silver rules in that catalog is blocked while a Gold table elsewhere reads the table; changing or deleting the Gold table removes the record. If DataFlow can't write there, the save still works and says so.
- Lineage shows another catalog's Silver table as its own node with a dotted border and the catalog name.
- `GET /api/gold/silver-tables?catalog=` lists another catalog's Silver tables (not for guests).

**How to use:** **Gold Layer**: add up to 5 joins, pick a **Catalog** for the base and each join, tick **Match ignoring case and spaces** if needed, then **Dry run** and **Save**.

**How to connect:** Your Databricks login (and the pipeline's run-as user) needs `USE CATALOG`, `USE SCHEMA` and `SELECT` on the other catalog's `silver` schema.

## Phase 32: showcase website

- New page **Showcase site**: builds a static website that explains the project to anyone: agenda, business problem, implementation, how it works, key features, architecture, data ingestion, transformations, data quality, implementation details, phases, project structure, in and out of scope, assumptions, security notes, future improvements, errors faced, dashboards and screenshots.
- **Fill empty sections from my project** writes a first draft of every empty section from the saved configs (sources, Silver rules and checks, Gold tables). It never overwrites your text.
- **Diagrams are generated, not stored:** a Mermaid pipeline flow from Lineage and a Mermaid data model (Silver tables with their columns, Gold tables with dimensions and measures, joins as relationships, other catalogs included).
- **Images:** PNG, JPG or WebP, up to 3 MB each and 12 in total, stored in the landing volume under `_showcase/` (Bronze never reads that folder). Each one is shown under Dashboards, Pipeline or Screenshots.
- **The site:** one `index.html` with sticky navigation, scroll highlighting, animated counters, light and dark theme, diagram tabs, an expandable errors list and an image lightbox. All text is HTML-escaped. Mermaid loads from the jsDelivr CDN. Building the site stops if any text looks like a token.
- **Publish:** **Download site (zip)** works with any free static host. **Deploy to Vercel** uploads the files to the user's own Vercel account (file API, then one production deployment) and shows the `name.vercel.app` link. The Vercel token is stored in the Databricks secret scope like the GitHub token and is never returned to the browser. Vercel's Hobby plan is free for personal, non-commercial use; its limits can change.
- Texts are stored as JSON under the `showcase` key in `metadata.project_info`. Guests can preview and download but can't save, upload or deploy.
- New routes under `/api/showcase`: `GET`/`PUT` (texts), `GET /drafts`, `POST /images`, `DELETE /images/{id}`, `GET /preview`, `GET /zip`, `GET`/`POST`/`DELETE /vercel`, `POST /deploy`.

**How to use:** **Showcase site**: **Fill empty sections from my project**, edit, add images, **Save**, **Preview site**, then **Download site (zip)** or **Deploy to Vercel**.

**How to connect:** Vercel: Account Settings → Tokens → create a token, paste it on the page and click **Save token**. It is kept in the Databricks secret scope.

## Phase 33: delete on every layer

- **File Upload:** "Delete one uploaded file" under Recent uploads removes one file from the landing volume and its row in the upload log. The last file of a source is blocked (delete the whole source on Data Sources instead). Rows it already loaded into Bronze stay until a Full refresh run.
- **Bronze:** "Remove a source from Bronze" removes only the Bronze setup. The next pipeline run drops the Bronze table, and the files stay so it can be registered again. Silver rules on the source block it.
- **Silver and Gold** keep their existing "Delete Silver rules…" and "Delete Gold table…" buttons.
- Every delete checks first (nothing changes), lists what blocks it (including a running pipeline), and asks for the name to be typed again. Guests don't see the delete controls, and the backend refuses their changes.
- New routes: `GET /api/uploads/{upload_id}/delete-check`, `POST /api/uploads/{upload_id}/delete`, `GET /api/bronze/sources/{name}/delete-check`, `POST /api/bronze/sources/{name}/delete`.

**How to use:** **File Upload → Delete one uploaded file**, **Bronze → Remove a source from Bronze**. Each one checks first and asks for the name again.

**How to connect:** No new connection.

## Phase 34: capture dashboard and pipeline pictures

- **Capture dashboards and pipeline** on the Showcase page draws the Lineage graph and every saved dashboard (with live chart data) off-screen in the browser and turns them into PNG pictures with `html-to-image` (MIT, free). They are added under Pipeline and Dashboards.
- A capture carries an `auto_key` (`pipeline` or `dashboard:<name>`), so capturing again replaces the old picture in the same place instead of adding a copy. Captures of deleted dashboards are removed; uploaded pictures are never touched.
- Nothing new runs on the server: the pictures go through the existing `POST /api/showcase/images` (new optional `auto_key` field), with the same PNG check and 3 MB / 12-image limits.

**How to use:** **Showcase site → 3. Images → Capture dashboards and pipeline**. Click again after a change to replace the pictures.

**How to connect:** No new connection. The pictures are drawn in your browser.

## Phase 35: "Ask the data" on the showcase website

- **Showcase site → 5. Ask the data:** tick the Gold tables visitors may ask about, set a daily limit (10 to 500), turn it on, then deploy the site again. The site gets an **Ask the data** box: a visitor's question goes to `POST /api/public/ask/{catalog}`, AI writes one SELECT on the shared tables only, and the answer is drawn as a number, bar chart, line chart or table. Each answer is added to a small dashboard on the page.
- **Its own key:** a random token that can only ask questions. Its SHA-256 hash is in `metadata.project_info`, and the token itself is in the Databricks secret scope so the site can be rebuilt. **Make a new key** stops the old one, and **Turn off** stops the box at once.
- **Locked down:** the model sees only the shared Gold tables, and the SQL may read only them (Silver is never reachable). The same read-only check as the assistant applies, plus at most 100 rows, the AI query timeout, 4 questions a minute and 30 a day per visitor, and the daily limit for the whole site. The counters are in memory and restart with the backend. Errors never show stack traces.
- **No CORS changes:** the site sends a plain-text POST (no preflight), and only this route answers with `Access-Control-Allow-Origin: *`. No cookies or credentials are involved.
- **Cost:** each question uses the Databricks AI model endpoint and the SQL warehouse. That counts toward the Free Edition daily usage limit, or is billed on a paid workspace. Render's free plan sleeps when idle, so the first question can take up to a minute.
- The site gets the API address from `PUBLIC_API_URL` if it's set, otherwise from the address the app called.

**How to use:** **Showcase site → 5. Ask the data**: tick Gold tables, set the daily limit, **Turn on**, then deploy the site again.

**How to connect:** The site calls `POST /api/public/ask/{catalog}` on your backend. Set `PUBLIC_API_URL` on Render to your backend's public address if the site should use a different one.

## Phase 37: live dashboards on the showcase website

- **Showcase site → 6. Live dashboards:** tick up to 6 saved dashboards, pick how often an open page checks for new data (5, 15, 30 or 60 minutes), turn it on, then deploy the site once. The site gets a **Live dashboards** card in Results: on load, and again on every check while the page is open, it calls `POST /api/public/live/{catalog}` and draws the charts (KPI, bar, line, pie, table) with the newest Gold data. Each pipeline run, scheduled (for example an hourly API source) or started by hand, shows up on the site without a redeploy.
- **Cached per pipeline run:** at most once a minute the backend asks the Pipelines REST API (no SQL warehouse) for the newest completed, non validate-only run. It runs the saved chart queries again only when that run is new, so the warehouse starts once per run, not once per visitor. With no finished run to go by, it refreshes at most every 15 minutes. The page shows which run the data comes from and an **Updated** tag when new data arrives.
- **Its own key, like Ask the data:** a random token that can only read the picked dashboards' chart numbers. Its SHA-256 hash is in `metadata.project_info` and the token is in the Databricks secret scope. It doesn't expire (unlike 1 to 30 day dashboard links); **Make a new key** stops the old one, and **Turn off** stops the live charts at once. Changing the picked dashboards takes effect on the next check, with no deploy.
- **Locked down:** visitors get chart titles, types, column names and numbers only: never the SQL, table names, other tables, the workspace or a credential. Plain-text POST (no preflight), `Access-Control-Allow-Origin: *` on this route only, no cookies. Charts are drawn with DOM nodes and `textContent`, never `innerHTML`.

**How to use:** **Showcase site → 6. Live dashboards**: tick up to 6 dashboards, pick the check interval, **Turn on**, deploy the site once.

**How to connect:** The site calls `POST /api/public/live/{catalog}` with its own key (kept in the secret scope). No redeploy is needed for new data.

## Phase 38: Databricks AI/BI dashboards, live in the app and on the site

- **BI Dashboards page:** build a dashboard in Databricks (AI/BI) on your Gold tables and publish it with embedded credentials, then add it here by picking it or pasting its link. It is drawn live in the app with the official `@databricks/aibi-client`, shown under **Results → Databricks dashboards** on the showcase site (deploy the site again once), and listed in the GitHub export as `dashboards/README.md` plus `configs/bi_dashboards.json`.
- **Always current:** the dashboards query Gold when they are opened, so after each scheduled pipeline run they show the new data with no redeploy.
- **How viewers get in (Databricks "embedding for external users"):** a service principal with CAN RUN on the dashboard. Its OAuth secret is in the Databricks secret scope and only its client ID is in `metadata.project_info`. For each viewer the backend swaps the secret for a token that can show only that one published dashboard and expires after an hour. The site calls `GET /api/public/bi/{catalog}/{dashboard_id}` (plain GET, `Access-Control-Allow-Origin: *`), which answers only for dashboards ticked "on site", with at most 20 requests a minute per visitor. Errors never show Databricks details.
- **One-time setup in Databricks:** create the service principal (Databricks SQL access plus an OAuth secret), share the dashboard with it (CAN RUN), and under Settings → Security → Embed dashboards allow the app's and the site's domains.
- **Cost:** free on Databricks Free Edition. Each view runs the dashboard's queries on the SQL warehouse, which counts toward the Free Edition daily usage limit. Power BI (Publish to web needs Pro, $14/user/month) and Qlik Cloud (from $300/month; public viewing only on Premium) were left out on purpose.

**How to use:** Build and publish an AI/BI dashboard in Databricks (with **Embed credentials**), then **BI Dashboards** → pick it or paste its link → tick **Show it live on the showcase site** → deploy the site once.

**How to connect:** In Databricks: create a service principal with Databricks SQL access and an OAuth secret, give it CAN RUN on the dashboard, and allow your app and site domains under Settings → Security → Embed dashboards. Paste the client ID and secret on the BI Dashboards page and click **Connect**.

## Phase 39: database connectors (PostgreSQL, MySQL, MariaDB, SQL Server)

- **Data Sources → Add data from a database:** pick the type, enter host, port, database, a read-only user and its password, then **Connect and list tables**. Choose a table or view to see its first 10 rows and column types, pick **New rows by** (an id or `updated_at` that only grows, or none for a full copy) and **Refresh** (every 1 to 24 hours), then **Save and pull now**. The rows land in `landing/raw_files/<source>/YYYY/MM/DD/` as **Parquet** (decimals, dates and timestamps keep their types), the source is registered for Bronze, and the pipeline starts so Bronze, Silver and Gold refresh.
- **Incremental pulls:** with a **New rows by** column, each pull asks only for rows newer than the last value it saw (`WHERE col > %s ORDER BY col`), at most `DB_PULL_MAX_ROWS` (100,000) per pull; a bigger backlog lands over the next pulls, and rows that share one value are never split between two pulls. **Reset watermark** loads the whole table again. Without one, every pull lands a full copy (use Silver de-duplication), and tables over the limit are refused.
- **Database sources** list: last pull, rows, last value and any error, with **On schedule**, the refresh interval, **Pull now**, **Reset watermark** and **Remove** (forgets the settings and the login; the data stays, **Delete source** removes it and now also forgets a saved database source).
- **Read-only, three ways:** (1) use a login that can only `SELECT` (below); (2) DataFlow switches the session to read-only (`SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY` on PostgreSQL, `SET SESSION TRANSACTION READ ONLY` on MySQL and MariaDB) and refuses to continue if that fails; (3) it only ever sends `SELECT`s it builds itself, with table and column names checked against `information_schema` and values passed as parameters. SQL Server has no read-only session switch, so there the login's rights and (3) do the work.
- **Logins** are stored in the Databricks secret scope `dataflow` as `db_<catalog>_<source>` (user and password), are sent as `SecretStr`, and are never returned to the browser, written to a table or logged. Everything else is in `metadata.db_sources`.
- **Network:** pulls run in the backend (Render), because Databricks Free Edition notebooks can only reach a short list of trusted sites. Hosts must resolve to public addresses (set `DB_ALLOW_PRIVATE_HOSTS=true` only when running DataFlow on your own machine against a local database). TLS defaults to **verify**; **require** encrypts without checking a self-signed certificate. If your database only accepts known IPs, allow [Render's outbound IPs](https://render.com/docs/outbound-ip-addresses) for your region.
- **Scheduled pulls** come from a new GitHub Actions workflow, `.github/workflows/db-pulls.yml`, which runs at :05 every hour, wakes the backend and calls `POST /api/cron/db-pulls` with the `X-DataFlow-Cron` header. The backend pulls every source marked On schedule whose interval has passed, then starts the pipeline once. A failed source turns the workflow run red, and GitHub emails you. Set `CRON_SECRET` (32+ random characters) in Render, and `DATAFLOW_API_URL` plus `DATAFLOW_CRON_SECRET` (the same value) in GitHub's Actions secrets. Without them the workflow skips and the endpoint answers 404. GitHub may start scheduled runs a few minutes late, and switches them off after 60 days without a commit to the repository.
- Drivers are pure Python (`pg8000`, `PyMySQL`, `python-tds`), so nothing extra is installed on Render. PostgreSQL and MySQL/MariaDB were tested against real servers (PostgreSQL 16, MariaDB 10.11); SQL Server with unit tests only.
- New routes: `GET /api/db-sources/engines`, `POST /api/db-sources/browse`, `POST /api/db-sources/preview`, `GET /api/db-sources/saved`, `PUT|PATCH|DELETE /api/db-sources/saved/{name}`, `POST /api/db-sources/saved/{name}/pull`, `POST /api/db-sources/saved/{name}/reset-watermark`, and the open `POST /api/cron/db-pulls`.

**Read-only logins**

```sql
-- PostgreSQL
CREATE ROLE dataflow_reader LOGIN PASSWORD 'a-long-random-password';
GRANT CONNECT ON DATABASE shop TO dataflow_reader;
GRANT USAGE ON SCHEMA public TO dataflow_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO dataflow_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO dataflow_reader;

-- MySQL / MariaDB
CREATE USER 'dataflow_reader'@'%' IDENTIFIED BY 'a-long-random-password';
GRANT SELECT, SHOW VIEW ON shop.* TO 'dataflow_reader'@'%';

-- SQL Server / Azure SQL (in the database)
CREATE USER dataflow_reader WITH PASSWORD = 'a-long-random-password';  -- contained user; or map a login
ALTER ROLE db_datareader ADD MEMBER dataflow_reader;
```

**How to use:** **Data Sources → Add data from a database**: type, host, port, database, user, password → **Connect and list tables** → pick a table → **New rows by** and **Refresh** → **Save and pull now**. Manage it on the **Database sources** card.

**How to connect:** Create a read-only login (SQL above). The host must be public; allow [Render's outbound IPs](https://render.com/docs/outbound-ip-addresses) if your database has an IP allowlist. For hourly pulls set `CRON_SECRET` on Render and `DATAFLOW_API_URL` plus `DATAFLOW_CRON_SECRET` in GitHub → Settings → Secrets and variables → Actions.

## Phase 41: several files at once

- **File Upload** takes up to 20 files in one go (drop them, or pick several in the file browser, and add more later). Each file gets a row with its own source name, filled in from the file name without a date at the end (`orders_2026-12-16.csv` → `orders`), its status and a **Preview** button that shows its first rows and data profile. **Upload N files** sends them one after another to the same `POST /api/uploads` route as before, so one failure doesn't stop the rest and **Upload file** retries only what failed. Files that share a source name land in one source; the page warns when their columns differ.
- **AI Pipeline Builder** takes up to 10 files. Files with the same source name are one source (same columns and type, checked before the AI is asked); each other name is a new source. The AI plans Silver rules for every source and one Gold table that starts from one of them and may join the others (up to 5 joins, the same joins as the Gold page). Each join is checked: the joined table must be one of the new sources and both keys must be Silver columns, or the AI is asked once more. The plan card shows one Silver section per source and the joins under Gold; Silver edits that would remove a join key are refused.
- Build lands each source (all its files) and registers it, runs the pipeline once for Bronze, saves every source's Silver rules and runs once more, then Gold and the dashboard. A retry of the first step skips the sources already stored.
- Routes: `POST /api/builder/plan` and `POST /api/builder/land` now take the `file` field repeated (and `source_name` repeated for the plan, one per file). One file works as before. The plan answer adds `sources` (files and preview per source) and `plan.extra_sources` (the sources other than the Gold base).

**How to use:** **File Upload**: drop several files (for example `orders_2026-12-16.csv` and `payments_2026-12-16.csv`), check each source name, then **Upload N files**. **AI Pipeline Builder**: drop related files (for example `sample_data/customers.csv` and `sample_data/products.csv` with an orders file), keep or change the source names, type a goal such as "revenue by category", **Make a plan**, check each source's rules and the joins, then **Build pipeline and dashboard**.

**How to connect:** Nothing new.

## Phase 42: SQL Editor

- **SQL Editor** (left menu) works like the Databricks SQL editor. On the left, a catalog browser lists every catalog the Databricks login can read: open a catalog, schema and table to see columns and types, and click any name to put it into the query (names that need them get backticks). On the right: query tabs, the editor (CodeMirror 6, MIT: highlighting, line numbers, bracket matching, autocomplete of keywords and of every table and column you have opened), **Run** or Ctrl/Cmd+Enter (only the selected text if you select some; several statements separated by `;` run one after another, see Phase 42.1), **Format**, **Save**, **Saved queries** and **History**.
- **Results** come back in a grid with the row count and run time: click a column to sort, **Download CSV**, or switch to **Chart** (bar, line, pie or KPI; pick the label column and a number column, summed per label).
- **Read-only:** every query is parsed and checked with the same sqlglot guard as the AI assistant: exactly one `SELECT` (`WITH`, `UNION` and `VALUES` too), nothing that writes or changes anything (`INSERT`, `UPDATE`, `DELETE`, `MERGE`, `CREATE`, `DROP`, `ALTER`, `GRANT`, `SET`, `USE`...), no table functions (`read_files`...) and no risky functions (`secret`, `http_request`...). Comments are fine in the editor; they are left out of the SQL that runs. Tables are written `catalog.schema.table`, or `schema.table` for the project's catalog. At most 1,000 rows come back (`SQL_EDITOR_MAX_ROWS`; a bigger `LIMIT` is capped and the grid says so) and the warehouse stops a query after 2 minutes (`SQL_EDITOR_TIMEOUT_SECONDS`). Which catalogs can be read is decided by Unity Catalog permissions of the Databricks login.
- **Who can use it:** the admin login and connected users (on their own workspace). Guests can't: the page says so and the backend answers 403 on `/api/sql/`.
- **Kept where:** saved queries in `<catalog>.metadata.saved_queries` (shared by everyone who logs in to this catalog); open tabs and the last 20 runs only in this browser.
- **Cost:** each Run uses the SQL warehouse, which counts toward the Free Edition daily limit. Browsing catalogs, formatting and the editor itself don't start the warehouse.
- New routes: `POST /api/sql/run`, `POST /api/sql/format`, `GET /api/sql/catalogs`, `GET /api/sql/schemas?catalog=`, `GET /api/sql/tables?catalog=&schema=`, `GET /api/sql/columns?catalog=&schema=&table=`, `GET /api/sql/saved`, `PUT|DELETE /api/sql/saved/{name}`.

**How to use:** **SQL Editor** → open `samples` → `nyctaxi` → `trips` in the browser (or your own Gold tables) → write a query such as `SELECT pickup_zip, count(*) AS trips FROM samples.nyctaxi.trips GROUP BY 1 ORDER BY 2 DESC` → Ctrl/Cmd+Enter → sort the grid, **Chart** or **Download CSV** → **Save** to keep it.

**How to connect:** Nothing new.

## Phase 42.1: Run several statements

- Like the Databricks SQL editor, **Run** with several statements separated by `;` runs them one after another, top to bottom (up to 20). Each gets its own **Result** tab under the editor with its row count; the last one opens when the run ends, and you can click any tab to see its rows.
- Every statement is checked before any of them runs, so one write anywhere means nothing runs and the error names the statement and its line. If a statement fails on Databricks, the run stops there: its tab shows the error, earlier results stay, and later statements are marked "not run".
- Semicolons inside strings and comments don't split a statement. Selecting text still runs only the selection.
- New route: `POST /api/sql/split` (splits and checks; the editor then runs each statement with `POST /api/sql/run`).

**How to use:** **SQL Editor** → write `SELECT * FROM dataflow.bronze.products;` and `SELECT * FROM dataflow.bronze.orders;` on two lines → **Run** → switch between **Result 1** and **Result 2**.

**How to connect:** Nothing new.

## Future scope

- Alerts in Slack or Teams, and emails for quality drops and manual runs.
- Lazy-loaded pages for a smaller frontend bundle.
- Full multi-user accounts with per-user permissions.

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

Current suite: 456 backend tests (1 skipped without PyYAML, and 2 live database tests skipped unless `DATAFLOW_TEST_POSTGRES` / `DATAFLOW_TEST_MYSQL` are set, see `tests/test_db_sources.py`) and 202 frontend tests. CI also fails if any layer file in `bundle/src/` (`bronze_pipeline.py`, `silver_pipeline.py`, `gold_pipeline.py`) drifts from `backend/pipelines/`.

## Security notes
- Never commit `backend/.env`. Only `.env.example` files are tracked.
- Databricks credentials, `APP_PASSWORD` and `AUTH_SECRET` live only in Render's environment variables.
- The only frontend variable is the public backend URL.
- CORS allows only the local dev URL and the Vercel production URL.
- API keys and the GitHub token are stored in Databricks secrets, are sent as `SecretStr`, and are never returned to the browser.
- The API connector only allows `https` URLs whose every resolved IP is public, with no redirects, a 20s timeout and a 10 MB cap.
- The project export refuses to build if anything that looks like a Databricks token is in it.
- AI-suggested SQL goes through the same read-only check as the assistant before it is shown.
- The AI Pipeline Builder sends the model only column names, types and up to 20 sample rows, never a whole file or any credential, and never accepts custom SQL from it.
- The SQL Editor runs only checked read-only queries (one SELECT, no writes, no table or risky functions), caps rows and time, and is closed to guests.
- Database logins are kept in Databricks secrets, sessions are switched to read-only, only DataFlow-built `SELECT`s are sent, and only public database hosts are allowed. The scheduled-pull endpoint needs `CRON_SECRET` and is off without it.

## Project structure
```
backend/   FastAPI app (app/core, app/routers, app/services), tests/
backend/pipelines/  bronze_pipeline.py, silver_pipeline.py, gold_pipeline.py (one Lakeflow pipeline)
frontend/  React app (src/pages, src/components, src/services, src/utils)
scripts/   check.sh and exploration scripts
sample_data/  small synthetic CSV files
.github/workflows/ci.yml
.github/workflows/cd.yml
bundle/   (generated Databricks Asset Bundle)
```

## Contact

Built by Rohit Kumar. Questions, ideas or feedback? Feel free to connect: https://rohit-data-engineer-portfolio-vlvd.vercel.app/contact
