import { useEffect, useState } from 'react'
import { ExternalLink, KeyRound, Plus, RefreshCw, Trash2 } from 'lucide-react'
import EmbeddedDashboard from '../components/bi/EmbeddedDashboard'
import { getRole } from '../services/authToken'
import {
  addBiDashboard, connectServicePrincipal, disconnectServicePrincipal, getAvailableDashboards, getBiDashboards,
  removeBiDashboard, updateBiDashboard,
} from '../services/biService'
import { listGoldTables } from '../services/goldService'
import { dashboardIdFrom } from '../utils/biEmbed'

const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm'
const button = 'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50'
const primary = `${button} bg-indigo-600 text-white hover:bg-indigo-700`
const ghost = `${button} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`

const STEPS = [
  'In Databricks, build an AI/BI dashboard on your Gold tables (Dashboards → Create dashboard), then Publish it with "Embed credentials" on.',
  'Settings → Identity and access → Service principals → Add. Tick "Databricks SQL access", open Secrets and create an OAuth secret.',
  "On the dashboard, Share → give the service principal CAN RUN.",
  'Settings → Security → Embed dashboards: allow the domains of this app and of your showcase site (e.g. your-app.vercel.app).',
  'Connect the service principal below, add the dashboard, then deploy the showcase site again.',
]

function ServicePrincipal({ status, onChange, canEdit }) {
  const [clientId, setClientId] = useState('')
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = (task) => {
    setBusy(true)
    setError('')
    task()
      .then((data) => {
        setSecret('')
        onChange(data)
      })
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false))
  }

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="flex items-center gap-2 font-semibold text-slate-800"><KeyRound className="h-4 w-4" /> Service principal</h2>
      {status.connected ? (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-slate-600">Connected: <span className="font-mono">{status.client_id}</span>. Its secret is kept in the Databricks secret scope.</p>
          {canEdit && (
            <button type="button" className={ghost} disabled={busy} onClick={() => run(disconnectServicePrincipal)}>Disconnect</button>
          )}
        </div>
      ) : canEdit ? (
        <form className="grid gap-3 md:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); run(() => connectServicePrincipal(clientId, secret)) }}>
          <input className={input} aria-label="Client ID" placeholder="Client ID (Application ID)" value={clientId} onChange={(e) => setClientId(e.target.value)} />
          <input className={input} aria-label="OAuth secret" type="password" autoComplete="off" placeholder="OAuth secret" value={secret} onChange={(e) => setSecret(e.target.value)} />
          <button type="submit" className={primary} disabled={busy || !clientId.trim() || !secret.trim()}>Connect</button>
        </form>
      ) : (
        <p className="text-sm text-slate-500">Not connected yet. An admin connects it.</p>
      )}
      {error && <p className="whitespace-pre-wrap rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </section>
  )
}

function AddDashboard({ onAdded, full }) {
  const [available, setAvailable] = useState([])
  const [gold, setGold] = useState([])
  const [form, setForm] = useState({ ref: '', title: '', description: '', gold_tables: [], on_site: true })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    getAvailableDashboards().then(setAvailable).catch(() => setAvailable([]))
    listGoldTables().then((rows) => setGold(rows.map((r) => r.gold_name))).catch(() => setGold([]))
  }, [])

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))
  const toggleTable = (name) =>
    set('gold_tables', form.gold_tables.includes(name) ? form.gold_tables.filter((t) => t !== name) : [...form.gold_tables, name])
  const id = dashboardIdFrom(form.ref)

  const submit = (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    addBiDashboard({ ...form, ref: id || form.ref })
      .then((data) => {
        setForm({ ref: '', title: '', description: '', gold_tables: [], on_site: true })
        onAdded(data)
      })
      .catch((err) => setError(err.message))
      .finally(() => setBusy(false))
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold text-slate-800">Add a dashboard</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {available.length > 0 && (
          <select className={input} aria-label="Pick a dashboard" value={id} onChange={(e) => set('ref', e.target.value)}>
            <option value="">Pick one of your dashboards…</option>
            {available.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
        )}
        <input className={input} aria-label="Dashboard link or ID" placeholder="…or paste its link (…/dashboardsv3/<id>/published)"
          value={form.ref} onChange={(e) => set('ref', e.target.value)} />
        <input className={input} aria-label="Title" maxLength={80} placeholder="Title (default: its name in Databricks)"
          value={form.title} onChange={(e) => set('title', e.target.value)} />
        <input className={input} aria-label="Description" maxLength={300} placeholder="What it shows, in one sentence"
          value={form.description} onChange={(e) => set('description', e.target.value)} />
      </div>
      {gold.length > 0 && (
        <fieldset className="flex flex-wrap gap-2 text-sm">
          <legend className="mb-1 text-slate-600">Built on these Gold tables</legend>
          {gold.map((name) => (
            <label key={name} className="flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1">
              <input type="checkbox" checked={form.gold_tables.includes(name)} onChange={() => toggleTable(name)} /> {name}
            </label>
          ))}
        </fieldset>
      )}
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={form.on_site} onChange={(e) => set('on_site', e.target.checked)} />
        Show it live on the showcase site
      </label>
      {form.ref && !id && <p className="text-sm text-amber-700">That doesn't look like a dashboard link or a 32-character ID.</p>}
      {error && <p className="whitespace-pre-wrap rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button type="submit" className={primary} disabled={busy || !id || full}><Plus className="h-4 w-4" /> Add dashboard</button>
    </form>
  )
}

export default function BiDashboardsPage() {
  const canEdit = getRole() !== 'guest'
  const [state, setState] = useState({ loading: true, data: null, error: '' })
  const [reload, setReload] = useState(0)
  const [open, setOpen] = useState('')

  useEffect(() => {
    let active = true
    getBiDashboards()
      .then((data) => active && setState({ loading: false, data, error: '' }))
      .catch((e) => active && setState({ loading: false, data: null, error: e.message }))
    return () => {
      active = false
    }
  }, [reload])

  const data = state.data
  const dashboards = data?.dashboards ?? []
  const shown = dashboards.find((d) => d.id === open) ?? dashboards[0]
  const changed = (next) => setState({ loading: false, data: next, error: '' })
  const act = (task) => task().then(changed).catch((e) => setState((s) => ({ ...s, error: e.message })))

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-slate-600">
          Databricks AI/BI dashboards built on your Gold tables, shown live here, on the showcase site and listed in the
          GitHub export. They read Gold when opened, so after every scheduled run they show the new data. Free on
          Databricks Free Edition.
        </p>
        <button type="button" className={ghost} disabled={state.loading}
          onClick={() => { setState((s) => ({ ...s, loading: true })); setReload((k) => k + 1) }}>
          <RefreshCw className={`h-4 w-4 ${state.loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <details className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <summary className="cursor-pointer font-semibold text-slate-800">How to set it up (once)</summary>
        <ol className="mt-3 list-decimal space-y-1 pl-5">{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
      </details>

      {state.loading && !data && <p className="text-sm text-slate-500">Loading dashboards…</p>}
      {state.error && <p className="whitespace-pre-wrap rounded bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}

      {data && (
        <>
          <ServicePrincipal status={data} onChange={changed} canEdit={canEdit} />
          {canEdit && <AddDashboard onAdded={changed} full={dashboards.length >= data.max_dashboards} />}

          {dashboards.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              No dashboards yet. Publish one in Databricks and add it above.
            </p>
          ) : (
            <section className="space-y-3">
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Dashboards">
                {dashboards.map((d) => (
                  <button key={d.id} type="button" role="tab" aria-selected={shown?.id === d.id} onClick={() => setOpen(d.id)}
                    className={`rounded-full border px-3 py-1 text-sm ${shown?.id === d.id ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
                    {d.title}
                  </button>
                ))}
              </div>
              {shown && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-slate-800">{shown.title}</h2>
                      {shown.description && <p className="text-sm text-slate-600">{shown.description}</p>}
                      <div className="mt-1 flex flex-wrap gap-1">
                        {shown.gold_tables.map((t) => <span key={t} className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700">{t}</span>)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {canEdit && (
                        <label className="flex items-center gap-2 text-sm text-slate-700">
                          <input type="checkbox" checked={shown.on_site}
                            onChange={(e) => act(() => updateBiDashboard(shown.id, { on_site: e.target.checked }))} />
                          On showcase site
                        </label>
                      )}
                      <a href={shown.link} target="_blank" rel="noreferrer" className={ghost}>Open in Databricks <ExternalLink className="h-3.5 w-3.5" /></a>
                      {canEdit && (
                        <button type="button" className={ghost} aria-label={`Remove ${shown.title}`}
                          onClick={() => act(() => removeBiDashboard(shown.id))}><Trash2 className="h-4 w-4" /> Remove</button>
                      )}
                    </div>
                  </div>
                  {data.connected ? (
                    <EmbeddedDashboard key={shown.id} id={shown.id} />
                  ) : (
                    <p className="rounded bg-amber-50 p-3 text-sm text-amber-800">Connect the service principal above to see it live here.</p>
                  )}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}
