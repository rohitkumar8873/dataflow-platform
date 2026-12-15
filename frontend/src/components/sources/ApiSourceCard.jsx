import { createElement as h, useState } from 'react'
import { fetchApiSource, forgetApiKey } from '../../services/apiSourceService'

const EMPTY = { source_name: '', url: '', records_path: '', auth_header: 'Authorization', api_key: '' }
const BUTTON = 'rounded px-4 py-2 text-sm font-medium disabled:opacity-50'

function Field({ label, hint, ...props }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium text-gray-700">{label}</span>
      {h('input', { className: 'w-full rounded border border-gray-300 px-3 py-2 text-sm', ...props })}
      {hint && <span className="block text-xs text-gray-500">{hint}</span>}
    </label>
  )
}

export default function ApiSourceCard({ onLanded }) {
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const fetchNow = async () => {
    setBusy(true)
    setError('')
    setMessage('')
    setResult(null)
    try {
      const landed = await fetchApiSource(form)
      setResult(landed)
      setForm((f) => ({ ...f, api_key: '' })) // never keep the key in the page longer than needed
      onLanded?.(landed)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const forget = async () => {
    setBusy(true)
    setError('')
    try {
      await forgetApiKey(form.source_name)
      setMessage(`Saved key for ${form.source_name} removed.`)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-4 rounded-lg border bg-white p-4">
      <div>
        <h2 className="text-lg font-semibold">Add data from an API</h2>
        <p className="text-sm text-gray-600">
          DataFlow calls the API from the server, turns the JSON records into a CSV file and lands it like an upload.
          Then run Bronze as usual. The API key is kept in a Databricks secret scope, never in the browser or our tables.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Source name" placeholder="e.g. weather_daily" value={form.source_name}
          onChange={set('source_name')} hint="Lowercase letters, numbers and _. Becomes the Bronze table name." />
        <Field label="API URL (https only)" placeholder="https://api.example.com/v1/items" value={form.url}
          onChange={set('url')} />
        <Field label="Records path (optional)" placeholder="e.g. data.items" value={form.records_path}
          onChange={set('records_path')} hint="Where the list of records sits in the JSON. Empty means the whole response." />
        <Field label="Auth header" value={form.auth_header} onChange={set('auth_header')}
          hint="Authorization sends Bearer + key. Any other header (e.g. X-API-Key) sends the key as it is." />
        <Field label="API key (optional)" type="password" autoComplete="off" value={form.api_key}
          onChange={set('api_key')} hint="Saved in a Databricks secret scope. Leave empty to use the saved key, or for public APIs." />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={fetchNow} disabled={busy || !form.source_name || !form.url}
          className={`${BUTTON} bg-indigo-600 text-white hover:bg-indigo-700`}>
          {busy ? 'Working…' : 'Fetch now'}
        </button>
        <button type="button" onClick={forget} disabled={busy || !form.source_name}
          className={`${BUTTON} border border-gray-300 text-gray-700 hover:bg-gray-50`}>
          Forget saved key
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {message && <p className="text-sm text-gray-700">{message}</p>}
      {result && (
        <p className="text-sm text-green-700">
          Landed {result.rows} rows at <code className="break-all">{result.stored_path}</code>
          {result.used_saved_key ? ' (used the saved key)' : ''}. Next: run Bronze to ingest it.
        </p>
      )}
    </section>
  )
}
