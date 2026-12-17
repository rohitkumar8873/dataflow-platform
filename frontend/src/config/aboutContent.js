// Text for the About page. Kept here, apart from the layout, so it is easy to update.
export const ABOUT_INTRO =
  'DataFlow is a self-service data engineering platform on Databricks. You bring data from a file, an API or a ' +
  'database, and the platform builds a governed medallion pipeline (Bronze, Silver, Gold), dashboards and a ' +
  'website about the project from it. Every rule is stored as metadata, so adding a new dataset needs ' +
  'configuration, not new code.'

export const HOW_IT_WORKS = [
  { title: 'Land', text: 'Upload a CSV, Excel, JSON or Parquet file, fetch any JSON API (the AI finds the records), or pull a table from PostgreSQL, MySQL, MariaDB or SQL Server. It is stored in a Unity Catalog volume, by source and date.' },
  { title: 'Bronze', text: 'One Lakeflow pipeline reads new files with Auto Loader, adds audit columns and cleans column names. Raw and append-only.' },
  { title: 'Silver', text: 'Rules from the Silver page clean the rows: trim, cast, rename, dates, value maps, the latest row per key and quality checks.' },
  { title: 'Gold', text: 'Group-by columns and measures (sum, avg, count, min, max) build business-ready tables, with filters and up to 5 joins, even across catalogs.' },
  { title: 'Use', text: 'Dashboards re-query Gold, and Databricks AI/BI dashboards can be embedded. The AI assistant answers questions with read-only SQL. The AI Pipeline Builder plans all of it from one file or several related files.' },
  { title: 'Watch', text: 'Data Lineage maps each file to its dashboards, Data Quality tracks every check across runs, a schedule runs the pipeline (and refreshes API and database sources) on a timer, and Alerts flag what went wrong.' },
  { title: 'Share', text: 'Share read-only dashboard links, export to GitHub, and publish a showcase website with live dashboards and an Ask the data box.' },
]

export const ARCHITECTURE = [
  { name: 'React app (Vercel)', text: 'Pages and forms. Holds only the public backend URL and a login token.' },
  { name: 'FastAPI backend (Render)', text: 'Validates every request, compiles rules to SQL and keeps the Databricks credentials.' },
  { name: 'Databricks', text: 'Unity Catalog, a SQL warehouse, one metadata-driven pipeline and a Model Serving endpoint for AI.' },
  { name: 'GitHub Actions', text: 'Runs tests, lint and build on every push, then deploys when they pass.' },
]

export const IMPLEMENT_STEPS = [
  { title: 'Get the code', code: 'git clone https://github.com/rohitkumar8873/dataflow-platform.git\ncd dataflow-platform' },
  { title: 'Start the backend', code: 'cd backend\npython3 -m venv venv && source venv/bin/activate\npip install -r requirements-dev.txt\ncp .env.example .env   # add your Databricks values here, never in the frontend\nuvicorn app.main:app --reload --port 8000' },
  { title: 'Start the frontend (new terminal)', code: 'cd frontend\nnpm ci\nnpm run dev   # opens on http://localhost:5173' },
  { title: 'Create the workspace objects', text: 'Open Settings and run Workspace setup. It creates the catalog, the landing, bronze, silver, gold and metadata schemas, the landing volume and the metadata tables, then deploys the pipeline.' },
  { title: 'Connect your services (optional)', text: 'API keys, database logins, the GitHub token, the Vercel token and the AI/BI service principal are typed on their pages and saved in the Databricks secret scope, never in the browser. The README table "How to connect everything" lists each one and where it goes.' },
  { title: 'Try it', text: 'Upload a file, register it on the Bronze page and run the pipeline. Then add Silver rules, a Gold table and a dashboard, or let the AI Pipeline Builder do all of it.' },
  { title: 'Deploy (optional)', text: 'Backend on Render with the same variables as backend/.env. Frontend on Vercel with only VITE_API_BASE_URL. Allow the Vercel URL in CORS_ORIGINS.' },
]

export const IN_SCOPE = [
  'File upload (CSV, Excel, JSON, Parquet) with a preview, into a Unity Catalog volume',
  'Data profiling on upload: column types, nulls, top values and suggested Silver rules',
  'Any JSON API to a table: the AI finds the records, a Databricks notebook lands them and builds the tables; keys kept in Databricks secrets',
  'Saved API sources refreshed before every scheduled pipeline run, loading only new rows if you pick a column',
  'Database connectors (PostgreSQL, MySQL, MariaDB, SQL Server): read-only pulls of a table into Bronze, by hand or every 1 to 24 hours, only new rows if you pick a column',
  'AI fix for failing quality checks: finds why a check fails, dry-runs the fix, saves it only when you apply it',
  'Bronze ingestion with Auto Loader and audit columns',
  'Silver rules, deduplication and data quality checks (warn, drop, quarantine)',
  'Gold aggregations with a dry run before saving, reading Silver tables from this catalog or any other you can read',
  'A project name per catalog, asked on first visit and shown on every page',
  'A showcase website for each project, drafted from its metadata, to download or deploy to your own Vercel account',
  'On the showcase site: captured pictures, live dashboards that update after each pipeline run, and an Ask the data box limited to the Gold tables you pick',
  'Databricks AI/BI dashboards embedded live in the app and on the showcase site',
  'Delete on every layer (an uploaded file, a Bronze source, Silver rules, a Gold table, a whole source), always checked first',
  'Dashboards with bar, line, pie, table and KPI charts, CSV and PNG download, and read-only share links that expire',
  'AI Data Assistant (SELECT-only SQL), AI-suggested configs and the AI Pipeline Builder',
  'Pipeline monitoring from the pipeline event log',
  'Scheduled pipeline runs (hourly, daily or weekly) with pause, resume and next run times',
  'Data Quality history: pass rate and trend for every check across runs',
  'Data Lineage map from source file to Bronze, Silver, Gold and dashboards',
  'Alerts for failed runs and quality drops, failure emails from the schedule, and Stop for a running pipeline',
  'Password, read-only guest and connect-your-own-workspace logins',
  'Asset Bundle and project export, push to GitHub, CI/CD',
]

export const FUTURE_SCOPE = [
  'Alerts in Slack or Teams, and emails for quality drops and manual runs',
  'Change data capture (CDC) from databases, instead of batch pulls',
  'Streaming and real-time sources',
  'Full multi-user accounts with per-user permissions and audit',
  'Column-level lineage and impact analysis before a change',
  'Faster first load with lazy-loaded pages',
]

export const PREREQUISITES = [
  { group: 'Accounts', items: ['Databricks Free Edition workspace', 'GitHub account', 'Render and Vercel accounts (only to deploy, or to publish the showcase site)'] },
  { group: 'In Databricks', items: ['A SQL warehouse and its ID', 'A personal access token (kept in backend/.env only)', 'Unity Catalog, serverless pipelines and a Model Serving endpoint'] },
  { group: 'On your computer', items: ['Python 3.11 or newer', 'Node.js with npm', 'Git'] },
  { group: 'Good to know', items: ['Basic SQL and Python', 'The medallion idea: raw, clean, business', 'Free tiers can sleep, change or end, so this is for learning and demos'] },
]
