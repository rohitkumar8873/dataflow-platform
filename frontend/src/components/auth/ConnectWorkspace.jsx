import { createElement, useState } from 'react'
import { connectWorkspace } from '../../services/authService'
import { saveToken } from '../../services/authToken'

// Tiny wrappers: a form element and a text box
const Panel = (props) => createElement('form', props)
const Field = (props) => createElement('input', props)

const STEPS = [
  {
    title: 'Workspace URL',
    text: 'Open your Databricks workspace and copy the address from the browser bar, up to ".com".',
    example: 'https://dbc-1234abcd-5678.cloud.databricks.com',
  },
  {
    title: 'Access token',
    text: 'Profile picture (top right) → Settings → Developer → Access tokens → Manage → Generate new token. Add a comment such as "DataFlow" and set the lifetime to more than 31 days (for example 60), so you can choose the scope. For scope type pick "Other APIs", not "BI Tools", and give Full access to every scope: DataFlow runs pipelines, jobs, files and secrets, and a BI Tools token can only run SQL. Copy it: Databricks shows it only once.',
    example: 'dapi…',
  },
  {
    title: 'SQL warehouse ID',
    text: 'SQL Warehouses (left sidebar) → open your warehouse → Connection details. The ID is the last part of the HTTP path.',
    example: '/sql/1.0/warehouses/1a2b3c4d5e6f7a8b  →  1a2b3c4d5e6f7a8b',
  },
]

const boxClass =
  'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500'

// The visitor's own workspace. The token goes once to our backend over HTTPS, is tested, and is then kept
// only inside their encrypted session. It is never saved in a database or in this browser.
function ConnectWorkspace({ onConnected, onBack }) {
  const [host, setHost] = useState('')
  const [token, setToken] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const session = await connectWorkspace({ host, token, warehouseId })
      setToken('') // don't keep the access token in the page
      saveToken(session)
      onConnected()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="grid w-full max-w-4xl gap-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm md:grid-cols-2">
        <section>
          <h1 className="text-lg font-semibold text-slate-900">Connect your own Databricks</h1>
          <p className="mt-1 text-sm text-slate-600">
            Use DataFlow on your own workspace (Databricks Free Edition works). You need three things:
          </p>
          <ol className="mt-4 space-y-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">
                  {i + 1}
                </span>
                <div>
                  <p className="text-sm font-medium text-slate-800">{step.title}</p>
                  <p className="text-xs text-slate-600">{step.text}</p>
                  <code className="mt-1 block break-all text-xs text-slate-500">{step.example}</code>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <Panel onSubmit={submit} className="flex flex-col gap-3">
          <label className="text-sm font-medium text-slate-700">
            Workspace URL
            <Field value={host} onChange={(e) => setHost(e.target.value)} required
              placeholder="https://dbc-….cloud.databricks.com" className={boxClass} />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Access token
            <Field type="password" value={token} onChange={(e) => setToken(e.target.value)} required
              autoComplete="off" spellCheck={false} placeholder="dapi…" className={boxClass} />
          </label>
          <label className="text-sm font-medium text-slate-700">
            SQL warehouse ID
            <Field value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} required
              placeholder="1a2b3c4d5e6f7a8b" className={boxClass} />
          </label>

          <p className="rounded-md bg-slate-50 p-3 text-xs text-slate-600">
            🔒 Your token is checked once by the DataFlow backend and then kept only inside your encrypted session
            (up to 8 hours). It is never saved in a database or in this browser. Disconnect, or delete the token in
            Databricks, to end access at any time.
          </p>
          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="mt-auto flex items-center justify-between gap-3">
            <button type="button" onClick={onBack} className="text-sm text-slate-600 underline">
              Back
            </button>
            <button type="submit" disabled={busy}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
              {busy ? 'Testing connection…' : 'Test and connect'}
            </button>
          </div>
        </Panel>
      </div>
    </div>
  )
}

export default ConnectWorkspace
