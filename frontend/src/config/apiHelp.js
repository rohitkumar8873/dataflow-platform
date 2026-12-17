// Text of the help panel on Data Sources (API part). Keep it in step with the api section of guideSteps.js.
export const API_STEPS = [
  ['Name it and paste the URL', 'Source name becomes the Bronze table name (lowercase, numbers, _). The URL must be https and return JSON.'],
  ['Find records with AI (optional)', 'A dry run: shows where the records are and the first 5 rows. Nothing is saved. Fix the Records path by hand if the AI picks the wrong list.'],
  ['Run in Databricks', 'The usual choice. A notebook fetches the API from Databricks, lands the rows and, with Build tables now ticked, runs the pipeline. Starting takes 30 seconds to 2 minutes.'],
  ['Save for scheduled refresh', 'Appears once a preview or run worked. Pick a column that only grows (a time or an id) to load only new rows, and tick Refresh before each scheduled pipeline run.'],
  ['Set the schedule', 'On Pipeline Monitoring. Every scheduled run fetches the saved APIs first, then builds Bronze, Silver and Gold. Run now below does the same at once.'],
]

export const API_PROBLEMS = [
  ['HTTP 429 or "too many requests"', 'The free API is limiting our shared server. Use Run in Databricks instead of Fetch on server, or wait a few minutes.'],
  ['"Databricks could not reach" the site', 'Databricks Free Edition only allows some outside sites. Try Fetch on server, or pick another API.'],
  ['The AI found the wrong records', 'Type the Records path yourself, e.g. data.items or features, then preview again.'],
  ['401 or 403 from the API', 'The key is missing or wrong. Type it again (it is saved in a Databricks secret scope), check the Auth header name, or click Forget saved key and retry.'],
  ['Run now says "No new rows"', 'Nothing in the response is newer than the watermark. That is normal. Click Reset watermark to load everything again.'],
  ['The run finished but there is no table', 'Build tables now was off, or the pipeline is still running. Check Pipeline Monitoring, or run Bronze.'],
  ['A Silver check fails for every row', 'Usually a type mismatch, e.g. a time sent as milliseconds (1797466102570) checked as a date. Open the check on Data Quality and click Suggest a fix with AI, or change the rule on Silver Layer.'],
]
