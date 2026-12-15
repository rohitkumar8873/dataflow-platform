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
            "In Databricks, go to your profile picture, then Settings, Developer, Access tokens, Generate new token. Give it a comment such as \"DataFlow\" and a short lifetime (1 day is plenty). Copy it straight away, because Databricks shows it only once. It starts with dapi."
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
    "title": "Upload a file to land it in Databricks",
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
            "Drag a file here or click to browse. Allowed types are .csv, .json, .xlsx and .parquet, up to 50 MB. The source name you give it becomes the Bronze table name, for example products."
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
        "text": "uploading a new file under an existing source name adds it to that source. Next time Bronze runs, it picks up only the new file."
      }
    ]
  },
  {
    "id": "api",
    "nav": "API source",
    "step": "Step 2b",
    "title": "Or pull data from an API",
    "blocks": [
      {
        "type": "text",
        "text": "On Data Sources, DataFlow can call a web API for you. It turns the JSON into a CSV and lands it just like an upload."
      },
      {
        "type": "shot",
        "img": "sources.jpg",
        "alt": "Data Sources page with API form",
        "items": [
          [
            "Source name",
            "Lowercase letters, numbers and _. This becomes the Bronze table name."
          ],
          [
            "API URL",
            "Must start with https. Local and private addresses and redirects are blocked for safety."
          ],
          [
            "Records path",
            "Where the list of records sits in the JSON, for example data.items. Leave it empty if the whole response is the list."
          ],
          [
            "Auth header",
            "Authorization sends Bearer followed by your key. Any other header name, such as X-API-Key, sends the key as it is."
          ],
          [
            "API key (optional)",
            "Saved in a Databricks secret scope, never in the browser or the tables. Leave it empty for public APIs, or to reuse the key you saved before. \"Forget saved key\" deletes it."
          ],
          [
            "Fetch now",
            "The server calls the API, flattens nested fields into columns and lands the CSV."
          ],
          [
            "Data sources",
            "Every source with its file count, size and last upload time."
          ]
        ]
      },
      {
        "type": "tip",
        "label": "Try it:",
        "text": "source name users_api and URL https://jsonplaceholder.typicode.com/users land 10 rows, with no key needed."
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
      }
    ]
  },
  {
    "id": "monitoring",
    "nav": "Monitoring",
    "step": "Step 3b",
    "title": "Check run history and data quality",
    "blocks": [
      {
        "type": "text",
        "text": "Pipeline Monitoring shows every run of the pipeline that builds Bronze, Silver and Gold. It is read-only and never starts or changes the pipeline."
      },
      {
        "type": "shot",
        "img": "monitoring.jpg",
        "alt": "Pipeline Monitoring page with summary cards and recent runs",
        "items": [
          [
            "Summary cards",
            "The latest run's status, the success rate over the last 10 finished runs, the average run time, and the rows and quarantined rows in the latest run."
          ],
          [
            "Status",
            "COMPLETED or FAILED for each run, newest first."
          ],
          [
            "Rows written, quarantined, errors",
            "How much data each run wrote, how many rows a quarantine check set aside, and how many errors it hit. Errors in red mean the run failed."
          ],
          [
            "Trigger",
            "What started the run. API_CALL is a Run pipeline click in DataFlow. RETRY_ON_FAILURE is Databricks retrying a failed run by itself."
          ],
          [
            "Details",
            "Opens the details of that one run, including the error message when it failed."
          ],
          [
            "Refresh",
            "Reloads the history."
          ]
        ]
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
            "Combines two tables, for example orders with customers."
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
            "A pipeline seems stuck",
            "Startup takes a few minutes on serverless compute. Click Refresh. If it says Failed, open Pipeline Monitoring and click Details on that run to see the error."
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
]
