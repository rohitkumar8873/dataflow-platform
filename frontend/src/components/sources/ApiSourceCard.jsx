import { createElement as h, useEffect, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import {
  detectApiRecords, fetchApiSource, forgetApiKey, getNotebookRun, startNotebookRun,
} from '../../services/apiSourceService'

const EMPTY = {
  source_name: '', url: '', records_path: '', layout: 'auto', keep: [], auth_header: 'Authorization', api_key: '',
}
const BUTTON = 'rounded px-4 py-2 text-sm font-medium disabled:opacity-50'
const POLL_MS = 4000
const LAYOUT_TEXT = { rows: 'a list of records', columns: 'column-style lists (item i of each list is row i)' }

function Field({ label, hint, ...props }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium text-gray-700">{label}</span>
      {h('input', { className: 'w-full rounded border border-gray-300 px-3 py-2 text-sm', ...props })}
      {hint && <span className="block text-xs text-gray-500">{hint}</span>}
    </label>
  )
}

function Preview({ found }) {
  const { plan, columns, preview, rows } = found
  return (
    <div className="space-y-2 rounded border border-indigo-100 bg-indigo-50 p-3 text-sm">
      <p className="text-indigo-900">
        <Sparkles className="mr-1 inline h-4 w-4" aria-hidden="true" />
        {found.ai_used ? 'The AI found' : 'DataFlow found'} {rows} rows as {LAYOUT_TEXT[plan.layout]} at{' '}
        <code>{plan.path || '(the whole response)'}</code>
        {plan.keep.length > 0 && <> and adds <code>{plan.keep.join(', ')}</code> to every row</>}.
        {plan.explanation && <span className="block text-xs text-indigo-700">{plan.explanation}</span>}
      </p>
      {found.note && <p className="text-xs text-amber-700">{found.note}</p>}
      <div className="overflow-x-auto rounded border bg-white">
        <table className="min-w-full text-xs">
          <thead className="bg-gray-50">
            <tr>{columns.map((c) => <th key={c} className="px-2 py-1 text-left font-medium text-gray-600">{c}</th>)}</tr>
          </thead>
          <tbody>
            {preview.map((row, i) => (
              <tr key={i} className="border-t">
                {columns.map((c) => <td key={c} className="whitespace-nowrap px-2 py-1">{String(row[c] ?? '')}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function NotebookResult({ run }) {
  if (!run.done) {
    return (
      <p className="text-sm text-gray-700">
        The notebook is running in Databricks ({run.state.toLowerCase().replaceAll('_', ' ')}). Serverless start-up can take a minute…{' '}
        {run.run_page_url && h('a', { href: run.run_page_url, target: '_blank', rel: 'noreferrer', className: 'text-indigo-600 underline' }, 'Open the run')}
      </p>
    )
  }
  if (!run.ok) {
    return (
      <p className="text-sm text-red-600">
        The notebook run failed: {run.error || run.result}{' '}
        {run.run_page_url && h('a', { href: run.run_page_url, target: '_blank', rel: 'noreferrer', className: 'underline' }, 'See the run')}
      </p>
    )
  }
  const out = run.output || {}
  return (
    <div className="space-y-1 text-sm text-green-700">
      <p>
        Landed {out.rows} rows (plan from {out.plan_from}) and registered <code>{out.bronze_table}</code> for Bronze.
      </p>
      <p>
        {out.pipeline_update_id
          ? 'The pipeline is now building the Bronze, Silver and Gold tables. Follow it on Pipeline Monitoring.'
          : 'Run the pipeline from the Bronze page to create the table.'}{' '}
        {run.run_page_url && h('a', { href: run.run_page_url, target: '_blank', rel: 'noreferrer', className: 'text-indigo-600 underline' }, 'Open the notebook run')}
      </p>
    </div>
  )
}

export default function ApiSourceCard({ onLanded, pollMs = POLL_MS }) {
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState('')
  const [found, setFound] = useState(null)
  const [result, setResult] = useState(null)
  const [run, setRun] = useState(null)
  const [buildTables, setBuildTables] = useState(true)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const set = (key) => (e) => {
    const value = e.target.value
    // A new URL or path means the earlier AI plan no longer applies
    setForm((f) => ({ ...f, [key]: value, ...(key === 'url' || key === 'records_path' ? { layout: 'auto', keep: [] } : {}) }))
    if (key === 'url') setFound(null)
  }

  const landed = useRef(onLanded)
  useEffect(() => {
    landed.current = onLanded
  }, [onLanded])

  const runId = run && !run.done ? run.run_id : null
  useEffect(() => {
    if (!runId) return undefined
    let active = true
    const timer = setInterval(async () => {
      try {
        const latest = await getNotebookRun(runId)
        if (!active) return
        setRun(latest)
        if (latest.done && latest.ok) landed.current?.(latest.output)
      } catch (e) {
        if (active) setError(e.message)
      }
    }, pollMs)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [runId, pollMs])

  const start = async (kind, work) => {
    setBusy(kind)
    setError('')
    setMessage('')
    try {
      await work()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  const clearKey = () => setForm((f) => ({ ...f, api_key: '' })) // never keep the key in the page longer than needed

  const detect = () => start('detect', async () => {
    setFound(null)
    const answer = await detectApiRecords({ source_name: form.source_name, url: form.url, auth_header: form.auth_header, api_key: form.api_key })
    clearKey()
    setFound(answer)
    setForm((f) => ({ ...f, records_path: answer.plan.path, layout: answer.plan.layout, keep: answer.plan.keep }))
  })

  const runNotebook = () => start('notebook', async () => {
    setResult(null)
    setRun(null)
    const started = await startNotebookRun({ ...form, use_ai: true, run_pipeline: buildTables })
    clearKey()
    setRun(started)
    if (started.done && started.ok) onLanded?.(started.output)
  })

  const fetchNow = () => start('fetch', async () => {
    setRun(null)
    setResult(null)
    const landed = await fetchApiSource(form)
    clearKey()
    setResult(landed)
    onLanded?.(landed)
  })

  const forget = () => start('forget', async () => {
    await forgetApiKey(form.source_name)
    setMessage(`Saved key for ${form.source_name} removed.`)
  })

  const ready = !busy && form.source_name && form.url
  return (
    <section className="space-y-4 rounded-lg border bg-white p-4">
      <div>
        <h2 className="text-lg font-semibold">Add data from an API</h2>
        <p className="text-sm text-gray-600">
          Paste any JSON API. The AI looks at the response's structure and finds the records, also column-style data such
          as Open-Meteo, and plain code turns them into rows. <strong>Run in Databricks</strong> does it all in a notebook
          and, if you like, builds the Bronze, Silver and Gold tables right away. The API key is kept in a Databricks secret
          scope, never in the browser, the notebook or our tables.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Source name" placeholder="e.g. weather_delhi" value={form.source_name}
          onChange={set('source_name')} hint="Lowercase letters, numbers and _. Becomes the Bronze table name." />
        <Field label="API URL (https only)" placeholder="https://api.example.com/v1/items" value={form.url}
          onChange={set('url')} />
        <Field label="Records path (optional)" placeholder="empty: the AI finds it" value={form.records_path}
          onChange={set('records_path')} hint="Where the records sit in the JSON, e.g. data.items. Leave empty and the AI finds it." />
        <Field label="Auth header" value={form.auth_header} onChange={set('auth_header')}
          hint="Authorization sends Bearer + key. Any other header (e.g. X-API-Key) sends the key as it is." />
        <Field label="API key (optional)" type="password" autoComplete="off" value={form.api_key}
          onChange={set('api_key')} hint="Saved in a Databricks secret scope. Leave empty to use the saved key, or for public APIs." />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={detect} disabled={!ready}
          className={`${BUTTON} border border-indigo-300 text-indigo-700 hover:bg-indigo-50`}>
          <Sparkles className="mr-1 inline h-4 w-4" aria-hidden="true" />
          {busy === 'detect' ? 'Looking…' : 'Find records with AI'}
        </button>
        <button type="button" onClick={runNotebook} disabled={!ready || Boolean(runId)}
          className={`${BUTTON} bg-indigo-600 text-white hover:bg-indigo-700`}>
          {busy === 'notebook' ? 'Starting…' : 'Run in Databricks'}
        </button>
        <button type="button" onClick={fetchNow} disabled={!ready}
          className={`${BUTTON} border border-gray-300 text-gray-700 hover:bg-gray-50`}>
          {busy === 'fetch' ? 'Working…' : 'Fetch on server'}
        </button>
        <button type="button" onClick={forget} disabled={busy || !form.source_name}
          className={`${BUTTON} border border-gray-300 text-gray-700 hover:bg-gray-50`}>
          Forget saved key
        </button>
        <label className="ml-1 flex items-center gap-2 text-sm text-gray-700">
          {h('input', { type: 'checkbox', checked: buildTables, onChange: (e) => setBuildTables(e.target.checked) })}
          Build tables now (runs the pipeline)
        </label>
      </div>
      <p className="text-xs text-gray-500">
        Tip: if the server gets HTTP 429 (too many requests), use Run in Databricks: it calls the API from Databricks
        instead of our shared server. The notebook is also in your workspace under <code>notebooks/api_to_table</code>,
        to run by hand.
      </p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {message && <p className="text-sm text-gray-700">{message}</p>}
      {found && <Preview found={found} />}
      {run && <NotebookResult run={run} />}
      {result && (
        <p className="text-sm text-green-700">
          Landed {result.rows} rows at <code className="break-all">{result.stored_path}</code>
          {result.used_saved_key ? ' (used the saved key)' : ''}. Next: run Bronze to ingest it.
        </p>
      )}
    </section>
  )
}
