import { createElement as h, useState } from 'react'
import { DatabaseZap, ShieldCheck } from 'lucide-react'
import Card from '../ui/Card'
import { browseDatabase, previewDbTable, pullDbSource, saveDbSource } from '../../services/dbSourceService'
import PullResult from './PullResult'
import { ENGINES, REFRESH_HOURS, suggestSourceName } from '../../utils/dbEngines'

const EMPTY = { engine: 'postgresql', host: '', port: '', database: '', user: '', password: '', tls: 'verify' }
const INPUT = 'w-full rounded border border-gray-300 px-3 py-2 text-sm'
const BUTTON = 'rounded px-4 py-2 text-sm font-medium disabled:opacity-50'

const every = (n) => (n === 1 ? 'Every hour' : n === 24 ? 'Every day' : `Every ${n} hours`)
const tableKey = (t) => (t.schema ? `${t.schema}.${t.table}` : t.table)

function Field({ label, hint, children }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium text-gray-700">{label}</span>
      {children}
      {hint && <span className="block text-xs text-gray-500">{hint}</span>}
    </label>
  )
}

function Preview({ found }) {
  const names = found.columns.map((c) => c.name)
  return (
    <div className="overflow-x-auto rounded border border-slate-200">
      <table className="min-w-full text-xs">
        <thead className="bg-gray-50">
          <tr>
            {found.columns.map((c) => (
              <th key={c.name} className="whitespace-nowrap px-2 py-1 text-left font-medium text-gray-600">
                {c.name} <span className="font-normal text-gray-400">{c.type}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {found.rows.map((row, i) => (
            <tr key={i} className="border-t">
              {names.map((n) => <td key={n} className="whitespace-nowrap px-2 py-1">{String(row[n] ?? '')}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function DbSourceCard({ onSaved }) {
  const [form, setForm] = useState(EMPTY)
  const [tables, setTables] = useState(null)
  const [picked, setPicked] = useState('')
  const [found, setFound] = useState(null)
  const [choice, setChoice] = useState({ source_name: '', incremental_column: '', refresh_hours: 24, on_schedule: true })
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const engine = ENGINES.find((e) => e.key === form.engine)

  const set = (key) => (e) => {
    const value = e.target.value
    setForm((f) => ({ ...f, [key]: value }))
    if (key !== 'password') {
      setTables(null) // another server or login: list its tables again
      setFound(null)
      setPicked('')
    }
  }
  const setPick = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value
    setChoice((c) => ({ ...c, [key]: key === 'refresh_hours' ? Number(value) : value }))
  }
  const run = (kind, work) => async () => {
    setBusy(kind)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const connect = run('connect', async () => {
    setResult(null)
    setTables((await browseDatabase(form)).tables)
  })
  const pickTable = async (e) => {
    const key = e.target.value
    setPicked(key)
    setFound(null)
    const t = tables.find((x) => tableKey(x) === key)
    if (!t) return
    await run('preview', async () => {
      const data = await previewDbTable(form, t.schema, t.table)
      setFound(data)
      setChoice((c) => ({
        ...c,
        source_name: suggestSourceName(form.database, t.table),
        incremental_column: data.incremental_candidates[0] ?? '',
      }))
    })()
  }
  const saveAndPull = run('save', async () => {
    const name = choice.source_name.trim()
    await saveDbSource(name, form, {
      schema_name: found.schema, table: found.table, incremental_column: choice.incremental_column,
      refresh_hours: choice.refresh_hours, on_schedule: choice.on_schedule,
    })
    onSaved?.()
    setForm((f) => ({ ...f, password: '' })) // it is in the secret scope now
    setResult(await pullDbSource(name, true))
    onSaved?.()
  })

  const ready = form.host.trim() && form.database.trim() && form.user.trim() && form.password

  return (
    <Card title="Add data from a database">
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          <DatabaseZap className="mr-1 inline h-4 w-4" aria-hidden="true" />
          Pull a table from PostgreSQL, MySQL, MariaDB or SQL Server into the landing volume. It lands as Parquet
          (types kept), becomes a Bronze source, and refreshes on its own schedule.
        </p>
        <p className="rounded border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-900">
          <ShieldCheck className="mr-1 inline h-4 w-4" aria-hidden="true" />
          Read-only: use a login that can only SELECT. DataFlow also switches the session to read-only and only sends
          SELECT statements. The password is stored in the Databricks secret scope and never shown again.
        </p>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Field label="Database type">
            <select className={INPUT} value={form.engine} onChange={set('engine')} aria-label="Database type">
              {ENGINES.map((e) => <option key={e.key} value={e.key}>{e.label}</option>)}
            </select>
          </Field>
          <Field label="Host" hint="Public address, e.g. db.example.com">
            {h('input', { className: INPUT, value: form.host, onChange: set('host'), placeholder: 'db.example.com', 'aria-label': 'Host' })}
          </Field>
          <Field label="Port">
            {h('input', { className: INPUT, value: form.port, onChange: set('port'), placeholder: String(engine.port), inputMode: 'numeric', 'aria-label': 'Port' })}
          </Field>
          <Field label="Database">
            {h('input', { className: INPUT, value: form.database, onChange: set('database'), 'aria-label': 'Database' })}
          </Field>
          <Field label="User (read-only)">
            {h('input', { className: INPUT, value: form.user, onChange: set('user'), autoComplete: 'off', 'aria-label': 'User' })}
          </Field>
          <Field label="Password">
            {h('input', { className: INPUT, type: 'password', value: form.password, onChange: set('password'), autoComplete: 'new-password', 'aria-label': 'Password' })}
          </Field>
          <Field label="Encryption (TLS)" hint="Use require for servers with a self-signed certificate">
            <select className={INPUT} value={form.tls} onChange={set('tls')} aria-label="Encryption">
              <option value="verify">verify (recommended)</option>
              <option value="require">require (no certificate check)</option>
              <option value="off">off (local databases only)</option>
            </select>
          </Field>
        </div>

        <button type="button" onClick={connect} disabled={!ready || Boolean(busy)}
          className={`${BUTTON} bg-indigo-600 text-white hover:bg-indigo-700`}>
          {busy === 'connect' ? 'Connecting…' : 'Connect and list tables'}
        </button>

        {tables && (
          <Field label={`Table or view (${tables.length} found)`}>
            <select className={INPUT} value={picked} onChange={pickTable} aria-label="Table">
              <option value="">Choose a table…</option>
              {tables.map((t) => (
                <option key={tableKey(t)} value={tableKey(t)}>{tableKey(t)}{t.kind === 'view' ? ' (view)' : ''}</option>
              ))}
            </select>
          </Field>
        )}
        {busy === 'preview' && <p className="text-sm text-gray-500">Reading the first rows…</p>}

        {found && (
          <div className="space-y-3">
            <Preview found={found} />
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <Field label="Source name" hint="Becomes the Bronze table name">
                {h('input', { className: INPUT, value: choice.source_name, onChange: setPick('source_name'), 'aria-label': 'Source name' })}
              </Field>
              <Field label="New rows by" hint="An id or updated_at that only grows. None: a full copy every pull.">
                <select className={INPUT} value={choice.incremental_column} onChange={setPick('incremental_column')} aria-label="Incremental column">
                  <option value="">None (full copy)</option>
                  {found.columns.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.type})</option>)}
                </select>
              </Field>
              <Field label="Refresh">
                <select className={INPUT} value={choice.refresh_hours} onChange={setPick('refresh_hours')} aria-label="Refresh">
                  {REFRESH_HOURS.map((n) => <option key={n} value={n}>{every(n)}</option>)}
                </select>
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              {h('input', { type: 'checkbox', checked: choice.on_schedule, onChange: setPick('on_schedule'), 'aria-label': 'Pull on schedule' })}
              Pull on schedule (needs the hourly Database pulls workflow, see the README)
            </label>
            <button type="button" onClick={saveAndPull} disabled={!choice.source_name.trim() || Boolean(busy)}
              className={`${BUTTON} bg-emerald-600 text-white hover:bg-emerald-700`}>
              {busy === 'save' ? 'Saving and pulling…' : 'Save and pull now'}
            </button>
          </div>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}
        {result && <PullResult result={result} />}
      </div>
    </Card>
  )
}
