// Text of the in-app guide (/guide). Images live in public/guide/.
// Each section has blocks: text, heading, shot (screenshot + numbered items), tip, faq.
export const guideSections = [
  {
    "id": "sign-in",
    "nav": "Sign in",
    "step": "Step 1",
    "title": "Pick how you want to sign in",
    "blocks": [
      {
        "type": "text",
        "text": "Open dataflow-platform-sdgv.vercel.app. There are three ways in, and each one gives you different access."
      },
      {
        "type": "shot",
        "img": "login.jpg",
        "alt": "Login page with password box and two buttons",
        "items": [
          [
            "Password: full access",
            "The admin password unlocks everything: uploading, saving rules and running pipelines on the main workspace. Keep it private."
          ],
          [
            "Explore as guest (read-only)",
            "No password needed. You can open every page and look at the data, but any Save, Run or Delete is refused."
          ],
          [
            "Connect your own Databricks",
            "Enter your own workspace URL and a personal access token. Everything then runs on your free workspace. The backend keeps the token encrypted inside your session. It is never shown in the app's settings or stored in its tables."
          ]
        ]
      },
      {
        "type": "heading",
        "text": "Connecting your own Databricks"
      },
      {
        "type": "text",
        "text": "Use this to run DataFlow on your own free Databricks workspace. You need three things from Databricks, and the left side of the form shows where to find each one."
      },
      {
        "type": "shot",
        "img": "connect.jpg",
        "alt": "Connect your own Databricks form",
        "items": [
          [
            "Workspace URL",
            "Copy the address from your browser bar while Databricks is open, up to \".com\", for example https://dbc-1234abcd-5678.cloud.databricks.com."
          ],
          [
            "Access token",
            "In Databricks, go to your profile picture, then Settings, Developer, Access tokens, Generate new token. Give it a comment such as \"DataFlow\" and a lifetime of more than 31 days (for example 60), so you can choose the scope. For scope type pick \"Other APIs\", not \"BI Tools\", and give Full access to every scope: a BI Tools token can only run SQL, so connecting fails. Copy it straight away, because Databricks shows it only once. It starts with dapi."
          ],
          [
            "SQL warehouse ID",
            "Go to SQL Warehouses, open your warehouse, then Connection details. The ID is the last part of the HTTP path."
          ],
          [
            "Where to find each one",
            "The same three steps, written on the form itself."
          ],
          [
            "How your token is kept",
            "The backend checks it once, then keeps it only inside your encrypted session for up to 8 hours. It is never saved in a database or in the browser. To end access, log out or delete the token in Databricks."
          ],
          [
            "Test and connect",
            "Checks all three values against your workspace and signs you in. Then go to Settings and run the setup to create the catalog, schemas and pipeline on your workspace."
          ],
          [
            "Back",
            "Returns to the login page."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Never share your token",
        "text": "in a chat, a screenshot or an email. If it leaks, delete it in Databricks right away."
      }
    ]
  },
  {
    "id": "overview",
    "nav": "Overview",
    "step": "Step 1b",
    "title": "Get your bearings on the Overview",
    "blocks": [
      {
        "type": "text",
        "text": "After signing in you land here. Use it to check that everything is connected before you start."
      },
      {
        "type": "tip",
        "label": "First visit:",
        "text": "The first time you open a catalog, DataFlow asks for a project name, for example Retail sales analytics. It is shown above every page title. Change it, or add a one-line tagline, in Settings under Project."
      },
      {
        "type": "shot",
        "img": "overview.jpg",
        "alt": "Overview page with numbered markers",
        "items": [
          [
            "Sidebar",
            "The pages, listed in the order you normally use them, top to bottom."
          ],
          [
            "Catalog picker",
            "The Unity Catalog you are working in. Every page uses it, and each catalog has its own pipeline. Use dataflow unless you made your own."
          ],
          [
            "Backend status",
            "Connected means the API server is awake. If it can't connect, the free server is starting up. Wait about a minute, then click Retry."
          ],
          [
            "Counts at a glance",
            "Registered sources, recent uploads, Bronze, Silver and Gold tables, and the status of the latest pipeline run."
          ],
          [
            "Log out",
            "Ends your session. A guest or own-workspace session also ends here."
          ]
        ]
      }
    ]
  },
  {
    "id": "upload",
    "nav": "File upload",
    "step": "Step 2a",
    "title": "Upload files to land them in Databricks",
    "blocks": [
      {
        "type": "text",
        "text": "This is the quickest way to get data in. The file is copied into the landing volume, ready for Bronze."
      },
      {
        "type": "shot",
        "img": "upload.jpg",
        "alt": "File Upload page with drop zone and recent uploads",
        "items": [
          [
            "Drop zone",
            "Drag one or more files here or click to browse (up to 20 at once). Allowed types are .csv, .json, .xlsx and .parquet, up to 50 MB each. Each file gets its own row with a source name filled in from the file name (a date at the end, as in orders_2026-12-16.csv, is left out). The source name becomes the Bronze table name, for example products. Click Preview on a row to see its first rows and data profile, then Upload sends the files one after another, and each row shows its own result."
          ],
          [
            "Recent uploads",
            "Every upload, with its source name and the path where it landed: /Volumes/dataflow/landing/raw_files/source/date/. Use Refresh to update the list."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Tip:",
        "text": "uploading a new file under an existing source name adds it to that source. Next time Bronze runs, it picks up only the new file. Files that share a source name should have the same columns: the page warns you when they don't."
      },
      {
        "type": "tip",
        "label": "Delete one file:",
        "text": "under Recent uploads, choose the file in \"Delete one uploaded file\", then click \"Delete this file…\". DataFlow shows what goes (the file in the landing volume and its row in the upload log) and asks you to type the file name. Rows it already loaded into Bronze stay until you run the pipeline with Full refresh. The last file of a source can't be deleted here: delete the whole source on the Data Sources page instead."
      }
    ]
  },
  {
    "id": "api",
    "nav": "API to table",
    "step": "Step 2b",
    "title": "Or pull data from any API, with AI",
    "blocks": [
      {
        "type": "text",
        "text": "On Data Sources, paste any JSON API. The AI looks at the response's structure (keys, types and a few values, never your key) and works out where the records are, even column-style data such as Open-Meteo, where times and temperatures sit in separate lists. Plain code then turns them into rows. The AI only proposes a plan, and DataFlow checks it before using it."
      },
      {
        "type": "shot",
        "img": "sources.jpg",
        "alt": "Data Sources page: the AI found the records of a weather API, and a Databricks notebook run landed them",
        "items": [
          [
            "Source name and API URL",
            "The source name becomes the Bronze table name (lowercase letters, numbers and _). The URL must start with https. Local and private addresses and redirects are blocked."
          ],
          [
            "Records path",
            "Leave it empty and the AI finds the records. Type a path, such as data.items, to choose yourself."
          ],
          [
            "API key (optional)",
            "Saved in a Databricks secret scope, never in the browser, the notebook or the tables. Auth header: Authorization sends Bearer plus the key; any other header, such as X-API-Key, sends the key as it is."
          ],
          [
            "Find records with AI",
            "Fetches once and shows what it found, with a preview of the first rows. Nothing is saved yet."
          ],
          [
            "The AI's plan",
            "Where the records are, the layout (a list of records, or column-style lists) and any single values added to every row, such as latitude. If the AI can't answer, DataFlow's own rules find the records."
          ],
          [
            "Run in Databricks",
            "Runs the api_to_table notebook in your workspace. It fetches the API from Databricks, lands the rows as a CSV and registers the source for Bronze. With Build tables now ticked it also runs the pipeline, so the Bronze, Silver and Gold tables are built."
          ],
          [
            "Result",
            "How many rows landed, the Bronze table name and a link to the notebook run."
          ],
          [
            "Fetch on server",
            "Calls the API from DataFlow's own server instead. Quicker, but free APIs sometimes answer HTTP 429 there because the server's address is shared. Then use Run in Databricks."
          ]
        ]
      },
      {
        "type": "heading",
        "text": "Which button to use"
      },
      {
        "type": "faq",
        "items": [
          [
            "Find records with AI",
            "A dry run: it fetches once from DataFlow's server, shows the AI's plan and the first rows, and saves nothing. Use it to check a new API before landing it."
          ],
          [
            "Run in Databricks (the usual choice)",
            "Runs the api_to_table notebook on serverless compute. It takes 30 seconds to 2 minutes to start, then fetches from Databricks, lands the rows, registers the source for Bronze and, with Build tables now ticked, runs the pipeline. Best on the live site, because free APIs rarely refuse Databricks."
          ],
          [
            "Fetch on server",
            "Quick (a few seconds) and uses no Databricks compute, but only lands the CSV: run Bronze yourself afterwards. Use it for sites Databricks can't reach and on your local app. On the live site free APIs often answer HTTP 429, because the free server shares its internet address with many other apps."
          ],
          [
            "Forget saved key",
            "Deletes the saved API key for that source name from the Databricks secret scope."
          ]
        ]
      },
      {
        "type": "heading",
        "text": "Free APIs to test with (no key)"
      },
      {
        "type": "faq",
        "items": [
          [
            "crypto_markets: a flat list",
            "https://api.coingecko.com/api/v3/coins/markets?vs_currency=inr&per_page=50&page=1 gives 50 rows at the root: price, market cap and volume."
          ],
          [
            "dummy_users: records under a key, nested objects",
            "https://dummyjson.com/users?limit=100 gives 100 rows at users. Nested fields become columns such as address_city and company_name."
          ],
          [
            "weather_delhi: column-style lists",
            "https://api.open-meteo.com/v1/forecast?latitude=28.61&longitude=77.21&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m&forecast_days=2 gives 48 hourly rows at hourly, with latitude and longitude added to each row."
          ],
          [
            "india_gdp: a list of two parts",
            "https://api.worldbank.org/v2/country/IND/indicator/NY.GDP.MKTP.CD?format=json&per_page=70 has paging info first and the records second, so the AI should pick path 1. About 65 yearly rows: a good line chart."
          ]
        ]
      },
      {
        "type": "heading",
        "text": "Refresh an API on a schedule"
      },
      {
        "type": "text",
        "text": "Once Find records with AI or a run has worked, a green Save for scheduled refresh box appears under it. Saving keeps the URL and the records plan (never the key, which stays in the Databricks secret scope). Every saved source marked On schedule is fetched in Databricks before each scheduled pipeline run, so its tables stay up to date without any clicks. Set the timetable itself on Pipeline Monitoring."
      },
      {
        "type": "shot",
        "img": "api-saved.jpg",
        "alt": "Save for scheduled refresh box and the Saved API sources card on Data Sources",
        "items": [
          [
            "Only add new rows by",
            "Optional. Pick a column that only grows, such as a time or an id. Each run then lands only rows newer than the last one seen (the watermark), so the same rows are not loaded twice. Leave it on Every row to load the whole response each time."
          ],
          [
            "Refresh before each scheduled pipeline run",
            "Ticked: the API is fetched as the first step of every scheduled run. Unticked: it is only saved, to run by hand."
          ],
          [
            "Save API source",
            "Saves it, or updates it if the name is already saved. Up to 20 can be saved."
          ],
          [
            "The saved source",
            "Where it comes from, where the records are, the incremental column with its last value, and when it last ran with how many rows."
          ],
          [
            "On schedule",
            "Turn the scheduled refresh on or off. DataFlow updates the schedule job for you."
          ],
          [
            "Run now",
            "Fetches it now in Databricks and runs the pipeline, without waiting for the schedule. If nothing is new it says so and lands nothing."
          ],
          [
            "Reset watermark",
            "Forgets the last value seen, so the next run loads every row again. Remove (with a confirm) stops refreshing it; the landed files and tables stay."
          ]
        ]
      },
      {
        "type": "faq",
        "items": [
          [
            "What happens in a scheduled run?",
            "The schedule job first runs one api_to_table task per saved source, one after another, then the pipeline task builds Bronze, Silver and Gold. If one API fails, the others and the pipeline still run, and the job shows the failed task in red."
          ],
          [
            "Does it cost anything?",
            "No money on Free Edition, but each API task uses serverless compute from the daily quota, on top of the pipeline itself. Keep the schedule as rare as you need and only tick the sources you use."
          ],
          [
            "Which column should I pick for new rows?",
            "One whose values only go up: an event time, a created_at, or a growing id. Times written like 2026-12-16T06:00 and plain numbers both work. Do not pick a column that can change or repeat, such as a price or a name."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "The notebook:",
        "text": "open notebooks/api_to_table in your Databricks workspace to run it by hand: fill in the widgets at the top and click Run all. DataFlow rewrites it each time you click Run in Databricks, so keep your own changes in a copy."
      },
      {
        "type": "tip",
        "label": "Delete a source:",
        "text": "click it under Data sources, scroll down and click \"Delete source…\". DataFlow first shows what will go (its landed files, upload history, Bronze setup and saved API key) and what blocks it, such as Silver rules or a Gold table built on it, or a running pipeline. Type the name to confirm. The Bronze table itself is removed the next time the pipeline runs. This can't be undone."
      }
    ]
  },
  {
    "id": "database",
    "nav": "Database to table",
    "step": "Step 2b",
    "title": "Or pull a table from a database",
    "blocks": [
      {
        "type": "text",
        "text": "Data Sources can pull a table or view from PostgreSQL, MySQL, MariaDB or SQL Server. The rows land in the landing volume as Parquet (numbers, dates and timestamps keep their types), the table becomes a Bronze source, and the pipeline starts so Bronze, Silver and Gold refresh. Afterwards it can be pulled again every 1 to 24 hours, loading only new rows."
      },
      {
        "type": "tip",
        "label": "Before you start, make a read-only login.",
        "text": "In your database, create a user that can only SELECT (the README has the exact SQL for each database). The database must be reachable from the internet. If it only accepts known IP addresses, allow Render's outbound IPs for your region. A database on your own computer (localhost) only works when you run DataFlow on that computer too, with DB_ALLOW_PRIVATE_HOSTS=true in backend/.env."
      },
      {
        "type": "shot",
        "img": "database.jpg",
        "alt": "Add data from a database form with a table preview",
        "items": [
          [
            "Database type",
            "PostgreSQL, MySQL, MariaDB or SQL Server. Leave Port empty to use the usual one (5432, 3306 or 1433, shown in grey)."
          ],
          [
            "Host and port",
            "The public address of the database server, for example db.example.com or the host your cloud provider shows. No http:// in front."
          ],
          [
            "Database, user and password",
            "The database name and the read-only login. The password is saved in your Databricks secret scope when you save, and is never shown again."
          ],
          [
            "Encryption (TLS)",
            "Keep verify. Pick require for a server with a self-signed certificate: the connection is still encrypted, but the certificate is not checked. Use off only for a local test database."
          ],
          [
            "Connect and list tables",
            "Connects, switches the session to read-only and lists the tables and views your login can read. Nothing is saved yet."
          ],
          [
            "Table or view",
            "Pick one to see its first 10 rows and the type of each column."
          ],
          [
            "Source name",
            "Becomes the Bronze table name. Lowercase letters, numbers and _ ; it must be new."
          ],
          [
            "New rows by",
            "A column that only grows, such as an id or updated_at. Each pull then loads only rows newer than the last one seen. None loads a full copy every time (add de-duplication in Silver)."
          ],
          [
            "Refresh",
            "How often the scheduled pull runs: every 1 to 24 hours. Then click Save and pull now: the first pull lands the rows, registers the source for Bronze and starts the pipeline."
          ]
        ]
      },
      {
        "type": "heading",
        "text": "Keep it up to date"
      },
      {
        "type": "shot",
        "img": "database-saved.jpg",
        "alt": "Database sources list with schedule, pull and watermark controls",
        "items": [
          [
            "The source",
            "Database type, host, table, the New rows by column with the last value seen, and the last pull with its row count."
          ],
          [
            "On schedule",
            "Ticked sources are pulled by the hourly Database pulls workflow once their refresh time has passed."
          ],
          [
            "Refresh interval",
            "Change how often this source is pulled."
          ],
          [
            "Pull now",
            "Pulls new rows straight away and starts the pipeline."
          ],
          [
            "Reset watermark",
            "Forgets the last value, so the next pull loads the whole table again."
          ],
          [
            "Result",
            "What the last pull did, or why it failed. Remove forgets the settings and the login; the data stays until you use Delete source."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Turn on scheduled pulls (admin, once):",
        "text": "put one long random value (32+ characters) in CRON_SECRET on Render. In GitHub, under Settings, Secrets and variables, Actions, add DATAFLOW_API_URL (your backend address) and DATAFLOW_CRON_SECRET (the same value). The Database pulls workflow then runs every hour. Without them, Pull now still works and the schedule stays off. GitHub may start a scheduled run a few minutes late."
      },
      {
        "type": "faq",
        "items": [
          [
            "\"Could not connect to …\"",
            "Check the host and port, that the database accepts connections from the internet, and that Render's outbound IPs are allowed in its firewall."
          ],
          [
            "\"… is a private or internal address\"",
            "Local and private addresses are blocked on the hosted app. Use a public host, or run DataFlow on your own computer with DB_ALLOW_PRIVATE_HOSTS=true."
          ],
          [
            "\"… refused to switch the session to read-only\"",
            "DataFlow stops rather than risk a write. Use a normal user (not a proxy that blocks SET statements), ideally the read-only login from the README."
          ],
          [
            "Certificate error",
            "Choose require instead of verify for a server with a self-signed certificate."
          ],
          [
            "\"… has more than 100,000 rows\"",
            "Without New rows by, a table over 100,000 rows is refused. Pick an id or updated_at column: the backlog then lands over the next pulls."
          ],
          [
            "0 rows",
            "Nothing is newer than the last value seen. Reset watermark loads everything again."
          ]
        ]
      }
    ]
  },
  {
    "id": "profile",
    "nav": "Data profile",
    "step": "Step 2c",
    "title": "Check the file's quality before you build anything",
    "blocks": [
      {
        "type": "text",
        "text": "As soon as you pick a file on File Upload, a Data profile appears under the preview. It reads the whole file on the server, stores nothing, and tells you what needs cleaning."
      },
      {
        "type": "shot",
        "img": "profile.jpg",
        "alt": "Data profile on the File Upload page with summary cards, suggested Silver rules and one card per column",
        "items": [
          [
            "Summary",
            "Rows, columns, exact duplicate rows and how complete the file is. The key column is the one that is always filled and unique, so it can remove duplicates in Silver."
          ],
          [
            "Suggested Silver rules",
            "What DataFlow would clean, column by column: the key, dates stored as text, extra spaces, mixed case, numbers stored as text and empty values."
          ],
          [
            "Only columns with issues",
            "Hides the clean columns so you see only what needs work."
          ],
          [
            "A column with an issue",
            "The problem in orange, and the rule that fixes it in purple. Here the dates are text, so the suggestion is to cast them to a date."
          ],
          [
            "A clean column",
            "Type, how full it is, distinct values and the most common values. Number columns also show a small histogram: hover a bar to read it."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Next:",
        "text": "after the source is registered on Bronze, open Silver and click Use file profile. The suggested rules fill the Silver form, and you review them before you save."
      }
    ]
  },
  {
    "id": "bronze",
    "nav": "Bronze",
    "step": "Step 3",
    "title": "Run Bronze to turn files into raw tables",
    "blocks": [
      {
        "type": "text",
        "text": "Bronze reads every landed file for the enabled sources and loads it, unchanged, into a Delta table. Each row also records the file it came from."
      },
      {
        "type": "shot",
        "img": "bronze.jpg",
        "alt": "Bronze Layer page with pipeline buttons and sources",
        "items": [
          [
            "Run pipeline",
            "Loads only the new files since the last run."
          ],
          [
            "Full refresh",
            "Rebuilds every Bronze table from all files. Use it when you want to start clean."
          ],
          [
            "Details",
            "Shows more about the last run."
          ],
          [
            "Run status",
            "Running, Completed or Failed. Click Refresh to update it. A run usually takes a few minutes, because Databricks starts compute first."
          ],
          [
            "Enabled / Disable",
            "Only enabled sources are loaded when the pipeline runs."
          ],
          [
            "Preview",
            "Shows the first rows of that Bronze table."
          ],
          [
            "Register",
            "The source has files but no Bronze setup yet. This is normal after an API fetch. Click Register, then Run pipeline."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Remove a source:",
        "text": "at the bottom of the Sources card, choose a source in \"Remove a source from Bronze\" and click \"Remove from Bronze…\". Only the Bronze setup goes: the next pipeline run drops its Bronze table, and the uploaded files stay so you can register it again. Silver rules on the source, or a running pipeline, block it. Delete the Silver rules on the Silver page first, and any Gold table built on it on the Gold page before that."
      }
    ]
  },
  {
    "id": "monitoring",
    "nav": "Monitoring",
    "step": "Step 3b",
    "title": "Schedule the pipeline and check run history",
    "blocks": [
      {
        "type": "text",
        "text": "Pipeline Monitoring shows every run of the pipeline that builds Bronze, Silver and Gold. The Schedule card at the top can run the pipeline on a timetable (hourly, daily or weekly), pause it or remove it. The run list itself is read-only."
      },
      {
        "type": "shot",
        "img": "monitoring.jpg",
        "alt": "Pipeline Monitoring page with the Schedule card, summary cards and recent runs",
        "items": [
          [
            "How often",
            "Every few hours, daily or weekly (pick the days), the time, and your time zone."
          ],
          [
            "Save, pause or remove",
            "Save schedule creates or updates one Databricks job that runs the pipeline. Add email addresses to hear from Databricks when a scheduled run fails. Pause stops the schedule without deleting it, and Resume starts it again. Remove schedule deletes the job."
          ],
          [
            "Next runs",
            "The next three times the pipeline will run, in your time zone."
          ],
          [
            "Latest scheduled runs",
            "The last runs the job started, with a link to each run in Databricks."
          ],
          [
            "Summary cards",
            "The latest run's status, the success rate over the last 10 finished runs, the average run time, and the rows and quarantined rows in the latest run."
          ],
          [
            "Recent runs and trigger",
            "Every run, newest first, with rows written, quarantined rows and errors. Trigger says what started it: JOB_TASK is the schedule, API_CALL is a Run pipeline click, RETRY_ON_FAILURE is Databricks retrying by itself. Click Details for one run, including its error."
          ],
          [
            "Refresh",
            "Reloads the run history."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Cost:",
        "text": "each scheduled run uses serverless compute. On Databricks Free Edition it counts toward the daily usage limit, and on a paid workspace it is billed like any pipeline run. Pick the least frequent schedule you need, and pause it when you are not using it."
      },
      {
        "type": "tip",
        "label": "Saved API sources:",
        "text": "if any API source is saved with Refresh before each scheduled pipeline run, the Schedule card lists them, and every scheduled run fetches them first. Manage them on Data Sources under Saved API sources."
      }
    ]
  },
  {
    "id": "quality",
    "nav": "Data Quality",
    "step": "Step 3c",
    "title": "See whether data quality is getting better or worse",
    "blocks": [
      {
        "type": "text",
        "text": "Data Quality shows every Silver quality check across the latest pipeline runs, so you can spot a check that starts failing. It is read-only."
      },
      {
        "type": "shot",
        "img": "quality.jpg",
        "alt": "Data Quality page with summary cards, failed rows per run and the checks table",
        "items": [
          [
            "Summary cards",
            "For the selected run: the pass rate over all checks, how many checks failed, the failed rows compared with the run before, and the rows that were dropped."
          ],
          [
            "Failed rows per run",
            "One bar per run, oldest on the left. Click a bar to look at that run."
          ],
          [
            "Run chips",
            "The same runs as buttons. The highlighted one is the run shown below."
          ],
          [
            "Runs and Refresh",
            "Choose how many runs to compare, and reload."
          ],
          [
            "Filters",
            "Search for a check, pick one table, or tick Only failing."
          ],
          [
            "A check",
            "Its table, its action (warn keeps the row, drop removes it, quarantine moves it to a separate table), a sparkline over all runs, the change from the run before and the pass rate. Click the row for a chart and a table of every run."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Tip:",
        "text": "the checks come from the Silver page. Add or change a check there, run the pipeline, and it shows up here from the next run."
      },
      {
        "type": "heading",
        "text": "Fix a failing check with AI"
      },
      {
        "type": "text",
        "text": "Open a check that has failed and click Suggest a fix with AI. The AI looks at the check, the column types, the current rules and a few failing rows, and works out why it fails. Its fix is tried on the real table first, so you see how many rows fail now and with the fix before anything changes."
      },
      {
        "type": "shot",
        "img": "quality-fix.jpg",
        "alt": "A failing check on Data Quality with the AI's suggested fix",
        "items": [
          [
            "Suggest a fix with AI",
            "Shown for checks that failed at least once. Ask again for another idea. It takes 30 seconds to 2 minutes, because the fix is dry-run on the warehouse."
          ],
          [
            "Why it fails",
            "The AI's explanation in plain words, such as a time sent as milliseconds that the rule casts to a date."
          ],
          [
            "Now and with the fix",
            "The check's condition and action today and with the fix, and how many rows fail each way in a dry run on the real table."
          ],
          [
            "Rule changes",
            "Any column rule or new column the fix needs, old value crossed out, new value in green."
          ],
          [
            "Apply fix",
            "Saves the Silver rules with this change (your other rules stay). It takes effect on the next pipeline run."
          ]
        ]
      },
      {
        "type": "faq",
        "items": [
          [
            "What if the AI says the data is bad?",
            "Then the check is doing its job: the rows really are wrong. Nothing is offered to apply. Fix the data at the source, or set the action to drop or quarantine on the Silver page."
          ],
          [
            "Is it safe?",
            "The AI only proposes. Its condition is checked like one you type (no statements or subqueries), it may only use real columns, cannot drop a column or write custom SQL, and the result is dry-run before you see it. If an answer does not pass, it is asked once more and then you get a clear error."
          ]
        ]
      }
    ]
  },
  {
    "id": "alerts",
    "nav": "Alerts",
    "step": "Step 3d",
    "title": "See what needs attention, and stop a run",
    "blocks": [
      {
        "type": "text",
        "text": "Alerts lists failed pipeline runs, problems with the schedule, and Silver quality checks that started failing or got worse. While the pipeline runs, a status bar at the top of every page shows it, with a Stop button."
      },
      {
        "type": "shot",
        "img": "alerts.jpg",
        "alt": "Alerts page with the running pipeline bar and the bell at the top",
        "items": [
          [
            "Pipeline running",
            "Shows on every page while a run is in progress, with its state and run time. Stop asks first, then cancels the run. Tables keep what finished runs wrote, and the next run carries on from there. Databricks cannot pause a run, only stop it."
          ],
          [
            "Bell",
            "How many critical and warning alerts there are. Click it to open this page."
          ],
          [
            "Level filter",
            "Show all alerts, or only critical, warning or info."
          ],
          [
            "An alert",
            "What happened, when, and what to do next. Critical means a run failed. Warning means a quality check got worse. Info is something to know, such as a paused schedule."
          ],
          [
            "Open",
            "Jumps to the page that explains it, or to the run in Databricks."
          ],
          [
            "Refresh",
            "Checks again. Alerts are worked out each time from the run history, so they are never out of date."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Email:",
        "text": "add email addresses on the Schedule card in Pipeline Monitoring. Databricks then emails them when a scheduled run fails, with no extra service or cost."
      }
    ]
  },
  {
    "id": "silver",
    "nav": "Silver",
    "step": "Step 4",
    "title": "Clean the data in Silver",
    "blocks": [
      {
        "type": "text",
        "text": "Silver applies your cleaning rules to a Bronze table. You choose the rules, try them on real data, then save. The pipeline builds the Silver table from what you saved."
      },
      {
        "type": "tip",
        "label": "Shortcut:",
        "text": "click Use file profile to fill the form with the rules suggested by the Data profile of the latest uploaded file. Review them, then save."
      },
      {
        "type": "heading",
        "text": "4.1 Pick a source, or let AI suggest the rules"
      },
      {
        "type": "shot",
        "img": "silver1.jpg",
        "alt": "Silver page with source picker, Suggest with AI and SQL preview",
        "items": [
          [
            "Source",
            "Pick a Bronze source. Any rules you saved before load automatically."
          ],
          [
            "Suggest with AI",
            "The AI looks at the columns and proposes rules for each one, plus quality checks. Nothing is saved until you click Save rules."
          ],
          [
            "SQL preview",
            "The exact SQL the pipeline will run, read-only. It is useful for learning and for checking the AI's work."
          ]
        ]
      },
      {
        "type": "heading",
        "text": "4.2 Set rules per column"
      },
      {
        "type": "shot",
        "img": "silver2.jpg",
        "alt": "Silver column rules table",
        "items": [
          [
            "Trim",
            "Removes spaces at the start and end of text."
          ],
          [
            "Cast to",
            "Changes the type, for example to double, int or date. A value that can't be converted becomes empty instead of failing the run."
          ],
          [
            "Date formats",
            "For date and timestamp casts, add formats such as yyyy-MM-dd. They are tried in order."
          ],
          [
            "Fill nulls with",
            "A default value for empty cells, for example 0."
          ],
          [
            "Rename to / Drop",
            "Give a column a cleaner name, or leave it out of Silver."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Also on this table:",
        "text": "Case (upper or lower) and Value map, which replaces values with one FROM=TO per line. The primary key box above the table removes duplicates, and the newest row wins."
      },
      {
        "type": "heading",
        "text": "4.3 Add checks, dry-run, save and run"
      },
      {
        "type": "shot",
        "img": "silver3.jpg",
        "alt": "Silver derived columns, row filter, quality checks and run buttons",
        "items": [
          [
            "Derived columns",
            "New columns calculated from others, for example price * stock."
          ],
          [
            "Row filter",
            "Only rows that match are kept, for example amount > 0."
          ],
          [
            "Data quality checks",
            "A name, a condition and an action. warn keeps the row and counts it, drop removes it, and quarantine removes it but keeps a copy in a quarantine table."
          ],
          [
            "Dry run",
            "Runs your rules on real data and shows the result. It writes nothing."
          ],
          [
            "Save rules",
            "Checks the rules again, then saves them."
          ],
          [
            "Run pipeline",
            "Builds the Silver table from the saved rules."
          ],
          [
            "Status",
            "Shows the pipeline state. Use Refresh to update it and Details to see more."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Delete:",
        "text": "pick the source, then click \"Delete Silver rules…\" under the picker. DataFlow first shows what goes and what blocks it (a Gold table built on it, or a running pipeline), then asks you to type the name. Bronze and the landed files stay; the next pipeline run drops the Silver and quarantine tables."
      }
    ]
  },
  {
    "id": "gold",
    "nav": "Gold",
    "step": "Step 5",
    "title": "Summarise Silver into Gold business tables",
    "blocks": [
      {
        "type": "text",
        "text": "Gold tables answer business questions, such as revenue by city or stock by category. You pick a Silver table, choose how to group it and what to calculate, dry-run it, then save."
      },
      {
        "type": "shot",
        "img": "gold.jpg",
        "alt": "Gold Layer page",
        "items": [
          [
            "Open or name a Gold table",
            "Open one you saved, or type a new name using letters, numbers and _. Saving under an existing name updates it."
          ],
          [
            "Suggest with AI",
            "Proposes a grouping and measures for the chosen Silver table, for you to review."
          ],
          [
            "Base Silver table",
            "The cleaned table to summarise."
          ],
          [
            "Join another Silver table",
            "Adds up to 5 joins, for example orders with customers, then customers with regions."
          ],
          [
            "Custom SQL (optional)",
            "Your own SELECT over Silver tables. If you fill it in, it replaces the Group by, Measures and Filter fields."
          ]
        ]
      },
      {
        "type": "heading",
        "text": "Then choose how to group, what to calculate, and run it"
      },
      {
        "type": "shot",
        "img": "gold2.jpg",
        "alt": "Gold Group by, Measures, Filter and run buttons",
        "items": [
          [
            "Group by",
            "Click columns to select them. Gold gets one row per combination, for example one row per category."
          ],
          [
            "Measures",
            "For each one, give a name, a function and a column, for example sum_of_stock = sum of stock. sum and avg need a number column, and count_distinct counts unique values."
          ],
          [
            "Add measure",
            "Adds another calculation row. The × removes one."
          ],
          [
            "Filter",
            "Optional, for example status = 'DELIVERED'. It is applied before grouping."
          ],
          [
            "Dry run",
            "Shows the result and the generated SQL without writing anything."
          ],
          [
            "Save Gold table",
            "Needs a name. It checks everything again before saving."
          ],
          [
            "Run pipeline",
            "Builds the Gold table from the saved setup."
          ],
          [
            "Status",
            "The pipeline state. Use Refresh to update it."
          ]
        ]
      },
      {
        "type": "heading",
        "text": "Join several tables, from any catalog"
      },
      {
        "type": "text",
        "text": "Each catalog is its own project. A Gold table here can still read Silver tables that other projects built, for example customers in demo1 and regions in a third catalog. Add one join per table (up to 5); each join can match on a column of the base table or of an earlier join. A table appears in the lists once its Silver rules are saved; until the pipeline has built it, it shows as \"not built yet\" and can't be picked."
      },
      {
        "type": "shot",
        "img": "gold-catalog.jpg",
        "alt": "Gold Data section with a base table and two joins from two other catalogs",
        "items": [
          [
            "Catalog (base)",
            "Leave it on this project, or summarise another catalog's Silver table."
          ],
          [
            "Reload the table lists",
            "Reads the lists again, for example after you ran the pipeline in another catalog."
          ],
          [
            "Join catalog and table",
            "Each join picks its own catalog and table. A table can be used once."
          ],
          [
            "Match on a column of",
            "Which table the key comes from: the base table or an earlier join. Here regions joins on the customers' city."
          ],
          [
            "Join another Silver table",
            "Adds the next join, up to 5. For more, use Custom SQL."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Safe deletes:",
        "text": "The other catalog remembers that this Gold table reads its Silver table, so Delete Silver rules there is blocked until you change or delete this Gold table. Lineage shows that table with a dotted border and its catalog name."
      },
      {
        "type": "tip",
        "label": "Delete:",
        "text": "open the saved Gold table, then click \"Delete Gold table…\". A dashboard chart on it blocks the delete, so remove the chart first. The next pipeline run drops the table."
      }
    ]
  },
  {
    "id": "dashboards",
    "nav": "Dashboards",
    "step": "Step 6",
    "title": "Build a dashboard from Gold tables",
    "blocks": [
      {
        "type": "text",
        "text": "Charts re-query Gold every time they load, so they always show the latest pipeline results."
      },
      {
        "type": "shot",
        "img": "dash.jpg",
        "alt": "Dashboard Builder with charts",
        "items": [
          [
            "Open dashboard",
            "Switch between saved dashboards."
          ],
          [
            "Save dashboard",
            "Saves the charts under the name in the box beside it."
          ],
          [
            "Refresh data",
            "Reloads every chart from Gold."
          ],
          [
            "Add chart",
            "Pick a Gold table, a chart type (number, bar, pie or table), what to group by and what to measure."
          ],
          [
            "Edit / Remove",
            "Change or delete one chart."
          ],
          [
            "Table",
            "Shows the numbers behind a chart."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Careful:",
        "text": "Delete, in red at the top, removes the whole dashboard."
      },
      {
        "type": "heading",
        "text": "Share a dashboard, or download a chart"
      },
      {
        "type": "shot",
        "img": "share.jpg",
        "alt": "Share panel on the Dashboard Builder with a new link, the list of links and the CSV and PNG buttons",
        "items": [
          [
            "Share",
            "Shows on a saved dashboard. Only the admin (or anyone when login is off) can share. Guests and connected workspaces can't."
          ],
          [
            "How long",
            "Pick 1, 7 or 30 days, then Create link."
          ],
          [
            "The link",
            "Copy it now. For safety only a fingerprint of it is stored, so the full link is shown just this once. Anyone with it sees the charts and numbers, read-only, without logging in. No SQL, other tables or settings."
          ],
          [
            "Links that work now",
            "Every link still working, with its end date. Revoke stops one at once. Deleting the dashboard removes its links too."
          ],
          [
            "CSV and PNG",
            "On every chart, here and on a shared page. CSV is the chart's numbers. PNG is the picture with its title (and legend for a pie). Both are made in your browser, with no extra query."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Good to know:",
        "text": "a shared page re-runs the chart queries at most once a minute, however many people open it, so it costs little warehouse time. Each open still needs the backend and the SQL warehouse, which may take a minute to wake up on free plans."
      }
    ]
  },
  {
    "id": "assistant",
    "nav": "AI assistant",
    "step": "Step 6b",
    "title": "Ask questions in plain English",
    "blocks": [
      {
        "type": "text",
        "text": "The AI writes the SQL and the backend checks it before running: it must be read-only, Silver and Gold only, at most 200 rows and 30 seconds. The SQL is always shown so you can check the answer."
      },
      {
        "type": "shot",
        "img": "assistant.jpg",
        "alt": "AI Data Assistant with an answered question",
        "items": [
          [
            "Ask about",
            "Every Silver and Gold table, or one table only. With one table, any query that touches another table is refused."
          ],
          [
            "Your question",
            "For example \"Which city has the highest revenue?\""
          ],
          [
            "Ask",
            "Sends the question."
          ],
          [
            "Example questions",
            "Click one to try it."
          ],
          [
            "SQL that ran",
            "The checked query. Read it to learn SQL or to spot a wrong guess."
          ],
          [
            "Results",
            "The answer as a table."
          ]
        ]
      }
    ]
  },
  {
    "id": "builder",
    "nav": "AI Pipeline Builder",
    "step": "Step 6c",
    "title": "Build a whole pipeline from your files with AI",
    "blocks": [
      {
        "type": "text",
        "text": "The AI Pipeline Builder is the fastest way in. Give it one file, or up to 10 related files at once (for example customers, orders and products). The AI reads the column names and a few sample rows, then plans the Silver cleaning rules for each source, one Gold table (joining the sources when your goal needs it) and the dashboard charts. You check and change the plan, then one Build click creates everything. It works with CSV, Excel (.xlsx), JSON and Parquet files."
      },
      {
        "type": "shot",
        "img": "builder1.jpg",
        "alt": "AI Pipeline Builder page with the file drop zone, source name, goal and Make a plan button",
        "items": [
          [
            "Your file",
            "Drag one or more files here or click to browse. Excel files are turned into CSV before they are stored, because the Bronze pipeline can't read Excel directly. You don't need to do anything for that."
          ],
          [
            "Source name",
            "One per file, filled in from the file name. It must be a new name: it becomes the Bronze and Silver table name, and a name that already has files would mix two datasets. Give several files the same name when they have the same columns (for example one file per day); they become one source."
          ],
          [
            "What do you want to see? (optional)",
            "Tell the AI your goal in plain words, for example \"revenue by city\". Click a chip to use an example. Leave it empty to let the AI choose."
          ],
          [
            "Make a plan",
            "Asks the AI for the plan. Nothing is stored yet, so you can try again as often as you like."
          ]
        ]
      },
      {
        "type": "shot",
        "img": "builder2.jpg",
        "alt": "The AI's answer with explanation, file preview and the Silver rules",
        "items": [
          [
            "Your request",
            "The file and source name you sent, shown like a chat message."
          ],
          [
            "The AI's explanation",
            "A short summary of what the plan does and why."
          ],
          [
            "File preview",
            "Click to see the columns and the first rows the AI looked at."
          ],
          [
            "Silver: cleaning rules",
            "The Silver table name and the primary key. The newest row for each key is kept, so duplicates disappear."
          ],
          [
            "One rule per row",
            "The AI's cleaning rules for Silver, one per line. The next picture shows how to remove, add and change them."
          ]
        ]
      },
      {
        "type": "shot",
        "img": "builder3.jpg",
        "alt": "The plan with cleaning rules, checks, the Gold table, charts, the Add or change buttons and the Build button",
        "items": [
          [
            "Rules and checks",
            "Each line is one rule (such as \"cast to int\" or \"trim\") or one data quality check. Click the x at the end of a line to remove it. warn keeps a failing row and counts it, drop removes it, quarantine removes it and keeps a copy."
          ],
          [
            "Add or change",
            "Every part (Silver, Gold, Dashboard) has this button. It opens the full editor so you can add your own rules, measures and charts. See \"Add your own rules and charts\" below."
          ],
          [
            "Gold table name",
            "Change the end of the name. The start is always the source name, so the builder can never overwrite a Gold table you already have."
          ],
          [
            "Group by and measures",
            "One Gold row per group (here, per region), with the numbers to calculate for each group. One measure always stays, so its x is greyed out when it is the last one."
          ],
          [
            "Dashboard charts",
            "Change a chart's title or type (bar, line, pie, table, kpi), or remove it with the x."
          ],
          [
            "Build, or change your request",
            "Build pipeline and dashboard creates everything. Change file or goal goes back to the form with your file still chosen, so you can ask the AI again. Start over clears everything."
          ]
        ]
      },
      {
        "type": "heading",
        "text": "Add your own rules and charts"
      },
      {
        "type": "text",
        "text": "Each part of the plan (Silver, Gold and Dashboard) has an \"Add or change\" button. It opens the same editor as the Silver, Gold and Dashboard Builder pages: rules for every column (trim, case, cast, date formats, value map, fill empty values, rename, drop), derived columns, a row filter and checks for Silver; group-by columns and measures for Gold; and \"Add chart\" for the dashboard. Click Apply to keep your changes or Cancel to drop them. If a change doesn't fit, for example a chart without a title, the editor shows the reason and stays open."
      },
      {
        "type": "tip",
        "label": "Changes stay consistent",
        "text": "If you remove a Gold column that a chart uses, that chart becomes a KPI (one total) instead of breaking. If a Silver change would remove every column the Gold measures use, Apply refuses it and tells you to change Gold first."
      },
      {
        "type": "shot",
        "img": "builder4.jpg",
        "alt": "Build progress with five finished steps and buttons to open the results",
        "items": [
          [
            "The five Build steps",
            "Store the file, build Bronze, save Silver and run, save Gold and run, save the dashboard. The pipeline runs three times because each layer is checked against the real table before it. Expect about 3 to 4 minutes."
          ],
          [
            "Open the dashboard",
            "Opens the Dashboard Builder, where the new dashboard is saved under the Gold table's name."
          ],
          [
            "Bronze, Silver and Gold",
            "Open the layer pages to see the new tables. You can keep changing the rules there at any time."
          ],
          [
            "Build another",
            "Starts again with a new file."
          ]
        ]
      },
      {
        "type": "faq",
        "items": [
          [
            "A step failed. Do I start again?",
            "No. The failed step shows the reason, and \"Retry from this step\" continues from there; finished steps are kept. While it's stopped you can change the plan, for example remove the rule that failed, and then retry."
          ],
          [
            "It says the source name already exists.",
            "Pick a new source name. To replace an old source, disable it on the Bronze page first, then use a new name."
          ],
          [
            "Is my whole file sent to the AI?",
            "No. The AI sees the column names, their types and up to 20 sample rows, never the whole file, and never any password or token. Everything it suggests is checked by the same rules as the hand-made forms, and custom SQL is never accepted from it."
          ],
          [
            "Can guests use it?",
            "No. Building stores files and runs pipelines, so it needs the password or your own connected Databricks."
          ]
        ]
      }
    ]
  },
  {
    "id": "lineage",
    "nav": "Data Lineage",
    "step": "Step 6d",
    "title": "Trace any table from file to dashboard",
    "blocks": [
      {
        "type": "text",
        "text": "Data Lineage draws one map of every source, its Bronze, Silver and Gold tables, and the dashboards that use them. It is read from DataFlow's own settings, so a table appears as soon as its rules are saved."
      },
      {
        "type": "shot",
        "img": "lineage.jpg",
        "alt": "Data Lineage page with the layer map and the details panel for a Silver table",
        "items": [
          [
            "Layer chips",
            "How many items each layer has. Click a chip to hide or show that layer."
          ],
          [
            "Find and zoom",
            "Type part of a name to highlight the matching tables and their paths. Zoom in or out, or reset to 100%."
          ],
          [
            "A table",
            "Hover it to light up everything it comes from and everything it feeds. Click it to open the details. A dashed box is a disabled Bronze source."
          ],
          [
            "Details",
            "The full table name, key columns, quality checks, the live row count, what feeds it, what it feeds, and five sample rows."
          ],
          [
            "Open the page",
            "Jumps to the Bronze, Silver, Gold or Dashboard page for that item, to change it."
          ],
          [
            "Refresh",
            "Reloads the map after you save new rules."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Tip:",
        "text": "if a source stops at Bronze, it has no saved Silver rules yet. Open Silver, set the rules and save, and the rest of its path appears."
      }
    ]
  },
  {
    "id": "showcase",
    "nav": "Showcase site",
    "step": "Step 6e",
    "title": "Turn the project into a website",
    "blocks": [
      {
        "type": "text",
        "text": "When the pipeline works, Showcase site builds a website anyone can open: the agenda and business problem, how it works, the pipeline and data model diagrams, dashboards, screenshots, the errors you fixed, scope, security and next steps."
      },
      {
        "type": "shot",
        "img": "showcase1.jpg",
        "alt": "Showcase site page with the toolbar and section boxes",
        "items": [
          [
            "Fill empty sections from my project",
            "Writes a first version of every empty section from your saved sources, Silver rules, checks and Gold tables. Text you already wrote is never replaced."
          ],
          [
            "Save",
            "Saves the texts and the errors-faced list. It shows Saved when nothing changed."
          ],
          [
            "Preview site",
            "Builds the site from the saved texts and shows it below, exactly as visitors will see it."
          ],
          [
            "Sections",
            "Edit freely. Start a line with - for a bullet list. Empty sections are left off the site."
          ]
        ]
      },
      {
        "type": "heading",
        "text": "Add errors, images, then publish"
      },
      {
        "type": "text",
        "text": "Under Errors faced, add each problem with its cause and fix; the site shows them as an expandable list. Under Images, add dashboard PNGs (use a dashboard's PNG download), pipeline pictures and page screenshots, up to 12 images of 3 MB each. The diagrams are drawn from your saved configs every time, so they never go stale."
      },
      {
        "type": "shot",
        "img": "showcase2.jpg",
        "alt": "Publish section with zip download, Vercel deploy and the site preview",
        "items": [
          [
            "Download site (zip)",
            "index.html and the images. Open it locally, or host the folder anywhere for free."
          ],
          [
            "Vercel project name",
            "Lowercase letters, numbers and -. The site goes to name.vercel.app when that name is free."
          ],
          [
            "Deploy to Vercel",
            "Uploads the site to your own Vercel account. The first time, paste a token from Vercel (Account Settings, Tokens) and click Save token."
          ],
          [
            "Live link",
            "The public address. Deploy again after every change you want online."
          ],
          [
            "Preview",
            "The site itself: sticky menu, light and dark theme, tabs for the two diagrams, click an image to enlarge it."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Cost and safety:",
        "text": "Vercel's Hobby plan is free for personal, non-commercial use, and free-tier limits can change. The token is kept in your Databricks secret scope and is never shown again; Remove token deletes it. Guests can preview and download, but can't save or deploy."
      },
      {
        "type": "tip",
        "label": "Capture pictures automatically:",
        "text": "under 3. Images, click \"Capture dashboards and pipeline\". DataFlow draws the Lineage graph and every saved dashboard with its current data as PNG pictures, in your browser, and adds them under Pipeline and Dashboards (marked \"captured\"). Click it again after a change: each new capture replaces the old one, and pictures you uploaded yourself stay. Each chart runs one query on the SQL warehouse, and captures count toward the 12-image limit."
      },
      {
        "type": "tip",
        "label": "Let visitors ask the data:",
        "text": "in 5. Ask the data, tick the Gold tables visitors may ask about, set a daily limit and click \"Turn on\", then deploy the site again. The site gets an \"Ask the data\" box under Results: a visitor types a question, AI writes one read-only query on those tables only, and the answer appears as a number, bar chart, line chart or table. Each answer is added to a small dashboard on the page. Answers use live data, so new data shows without a redeploy. \"Make a new key\" stops the old site key (deploy again after it), and \"Turn off\" stops the box at once."
      },
      {
        "type": "tip",
        "label": "Cost:",
        "text": "every visitor question calls your Databricks AI model endpoint and runs one query on your SQL warehouse. On Free Edition this counts toward the daily usage limit; on a paid workspace it is billed. Keep the daily limit low. Each visitor can also ask at most 4 questions a minute and 30 a day. The limits restart when the backend restarts. On Render's free plan the first question after a quiet spell can take up to a minute while the server wakes up."
      },
      {
        "type": "tip",
        "label": "Live dashboards on the site:",
        "text": "in 6. Live dashboards, tick up to 6 saved dashboards, pick how often an open page checks for new data (5, 15, 30 or 60 minutes), click \"Turn on\" and deploy the site once. The site gets a Live dashboards card under Results that redraws the charts with the newest Gold data after every pipeline run, scheduled or by hand, with no redeploy. Visitors only get chart titles and numbers, never SQL or table names. \"Make a new key\" stops the old key and \"Turn off\" stops the live charts at once."
      }
    ]
  },
  {
    "id": "bi",
    "nav": "BI Dashboards",
    "step": "Step 6f",
    "title": "Show Databricks dashboards live",
    "blocks": [
      {
        "type": "text",
        "text": "Build an AI/BI dashboard in Databricks on your Gold tables, and BI Dashboards shows it live inside DataFlow and on your showcase site, and lists it in the GitHub export (dashboards/README.md). The dashboards read Gold every time they are opened, so after each scheduled pipeline run they show the new data without any redeploy."
      },
      {
        "type": "tip",
        "label": "Set up once:",
        "text": "publish the dashboard in Databricks with \"Embed credentials\" on. Create a service principal (Settings, Identity and access, Service principals), tick Databricks SQL access and create an OAuth secret. Give it CAN RUN on the dashboard (Share). Under Settings, Security, Embed dashboards, allow your app's domain and your showcase site's domain. Then paste the client ID and secret here and click Connect."
      },
      {
        "type": "tip",
        "label": "Add a dashboard:",
        "text": "pick it from the list or paste its link, tick the Gold tables it uses, and keep \"Show it live on the showcase site\" ticked to put it on the site. Deploy the site again once, and the live dashboard appears under Results."
      },
      {
        "type": "tip",
        "label": "Cost and safety:",
        "text": "free on Databricks Free Edition: no Power BI or Qlik licence is needed. Each view runs the dashboard's queries on your SQL warehouse, which counts toward the Free Edition daily usage limit. The OAuth secret is kept in your Databricks secret scope and is never shown again. Visitors only get a one-hour token that can show that one published dashboard, and each visitor can ask for at most 20 a minute."
      }
    ]
  },
  {
    "id": "settings",
    "nav": "Settings",
    "step": "Step 7",
    "title": "Set up catalogs, export your work and push to GitHub",
    "blocks": [
      {
        "type": "text",
        "text": "Settings is where you create a workspace setup, take your work out of DataFlow and keep a copy in GitHub."
      },
      {
        "type": "shot",
        "img": "settings.jpg",
        "alt": "Settings page with setup, Export and Push to GitHub",
        "items": [
          [
            "DataFlow catalog",
            "The catalog every page uses. Each catalog has its own pipeline."
          ],
          [
            "Setup checklist",
            "Catalog, schemas, landing volume, metadata tables and the Bronze to Silver to Gold pipeline. All green ticks means it is ready."
          ],
          [
            "Download project",
            "A zip with every source, Silver rule, Gold table and dashboard as JSON, plus the bundle. It contains no credentials."
          ],
          [
            "Download Databricks bundle",
            "Only the Databricks Asset Bundle. Deploy it with databricks bundle deploy."
          ],
          [
            "Repository",
            "owner/name, or paste the GitHub URL."
          ],
          [
            "Fine-grained token",
            "Create it on GitHub with access to only this repository, Contents set to Read and write, and a short expiry. It is kept in a Databricks secret scope."
          ],
          [
            "Connect repository",
            "After that, Push commits the project to a dataflow-export branch. DataFlow never writes to main: you open a pull request and merge it on GitHub."
          ]
        ]
      },
      {
        "type": "shot",
        "img": "catalogs.jpg",
        "alt": "Unity Catalog explorer",
        "items": [
          [
            "New catalog",
            "Creates a fresh catalog, for example for a separate demo."
          ],
          [
            "Catalogs",
            "Every catalog in the workspace. Ones marked system belong to Databricks."
          ]
        ]
      }
    ]
  },
  {
    "id": "cicd",
    "nav": "CI/CD",
    "step": "For developers",
    "title": "Every push is tested, then deployed",
    "blocks": [
      {
        "type": "text",
        "text": "This is on GitHub, not in the app. Open the repository's Actions tab to see it."
      },
      {
        "type": "shot",
        "img": "actions.jpg",
        "alt": "GitHub Actions page with CI and CD runs",
        "items": [
          [
            "Two workflows",
            "CI checks the code. CD deploys it."
          ],
          [
            "CD",
            "Starts after CI passes on main. It triggers a Render deploy and runs databricks bundle deploy. Each job skips itself until its repository secrets (RENDER_DEPLOY_HOOK_URL, DATABRICKS_HOST, DATABRICKS_TOKEN) are set."
          ],
          [
            "CI",
            "Runs on every push: backend tests, lint, frontend tests, a production build, and a check that the committed bundle matches the pipeline code."
          ]
        ]
      }
    ]
  },
  {
    "id": "help",
    "nav": "Problems",
    "step": "If something goes wrong",
    "title": "Common problems and fixes",
    "blocks": [
      {
        "type": "faq",
        "items": [
          [
            "\"Cannot reach the backend\"",
            "The free server sleeps after a period with no use. Wait about a minute, then click Retry on the Overview."
          ],
          [
            "Save or Run is refused",
            "You are signed in as a guest, which is read-only. Log out and sign in with the password or your own Databricks."
          ],
          [
            "Source says \"Not registered\"",
            "Go to Bronze, click Register, then Run pipeline."
          ],
          [
            "\"The API answered HTTP 429\"",
            "The API is limiting requests from DataFlow's shared free server. Click Run in Databricks instead, or use the local app."
          ],
          [
            "\"Databricks could not reach …\"",
            "Databricks Free Edition only lets notebooks call some outside sites. Use Fetch on server for that API, ideally from the local app."
          ],
          [
            "A pipeline seems stuck",
            "Startup takes a few minutes on serverless compute. Click Refresh. If it says Failed, open Pipeline Monitoring and click Details on that run to see the error."
          ],
          [
            "A scheduled run is waiting",
            "WAITING_FOR_RESOURCES means Databricks is queueing serverless compute, which can take a few minutes on Free Edition. If it never starts, the daily usage limit may be used up: pause the schedule and try again the next day."
          ],
          [
            "The lineage stops at Bronze",
            "That source has no saved Silver rules. Open Silver, set the rules, save, and click Refresh on Data Lineage."
          ],
          [
            "A Silver or Gold table is empty",
            "Run the step before it first: Bronze, then Silver, then Gold. Check that the source is Enabled."
          ],
          [
            "The AI refuses a question",
            "It only runs read-only SELECT queries on Silver and Gold. Rephrase the question, or pick \"All Silver and Gold tables\"."
          ]
        ]
      }
    ]
  }
];
