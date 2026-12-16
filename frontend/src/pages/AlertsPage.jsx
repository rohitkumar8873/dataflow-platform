import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ExternalLink, Info, Mail, RefreshCw, XCircle } from 'lucide-react'
import { ALERTS_EVENT, getAlerts } from '../services/alertsService'
import { formatTime } from '../utils/monitoringFormat'

const LEVELS = [
  { key: 'critical', label: 'Critical', icon: XCircle, tone: 'text-red-600', card: 'border-red-200 bg-red-50/40' },
  { key: 'warning', label: 'Warning', icon: AlertTriangle, tone: 'text-amber-600', card: 'border-amber-200 bg-amber-50/40' },
  { key: 'info', label: 'Info', icon: Info, tone: 'text-slate-500', card: 'border-slate-200 bg-white' },
]
const LEVEL = Object.fromEntries(LEVELS.map((l) => [l.key, l]))
const LINK_TEXT = { '/monitoring': 'Open Pipeline Monitoring', '/quality': 'Open Data Quality', '/bronze': 'Open Bronze' }

function AlertLink({ link }) {
  if (!link) return null
  const cls = 'inline-flex items-center gap-1 text-sm font-medium text-indigo-700 hover:underline'
  if (link.startsWith('http')) {
    return <a href={link} target="_blank" rel="noreferrer" className={cls}>Open in Databricks <ExternalLink className="h-3.5 w-3.5" /></a>
  }
  return <Link to={link} className={cls}>{LINK_TEXT[link] ?? 'Open'}</Link>
}

export default function AlertsPage() {
  const [state, setState] = useState({ loading: true, data: null, error: '' })
  const [reload, setReload] = useState(0)
  const [level, setLevel] = useState('all')

  useEffect(() => {
    let active = true
    getAlerts()
      .then((data) => {
        if (!active) return
        setState({ loading: false, data, error: '' })
        window.dispatchEvent(new CustomEvent(ALERTS_EVENT, { detail: data.counts }))
      })
      .catch((e) => active && setState({ loading: false, data: null, error: e.message }))
    return () => {
      active = false
    }
  }, [reload])

  const refresh = () => {
    setState((s) => ({ ...s, loading: true }))
    setReload((k) => k + 1)
  }
  const data = state.data
  const alerts = (data?.alerts ?? []).filter((a) => level === 'all' || a.level === level)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-slate-600">
          What needs attention now: failed pipeline runs, problems with the schedule, and Silver quality checks that
          started failing or got worse. Worked out each time from the run history, so it is always current. Read-only.
        </p>
        <button type="button" onClick={refresh} disabled={state.loading}
          className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${state.loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {data && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by level">
          {[{ key: 'all', label: 'All' }, ...LEVELS].map((l) => {
            const count = l.key === 'all' ? data.alerts.length : data.counts[l.key]
            return (
              <button key={l.key} type="button" aria-pressed={level === l.key} onClick={() => setLevel(l.key)}
                className={`rounded-full border px-3 py-1 text-sm ${level === l.key ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
                {l.label} · {count}
              </button>
            )
          })}
        </div>
      )}

      {state.loading && !data && <p className="text-sm text-slate-500">Checking runs, the schedule and data quality…</p>}
      {state.error && <p className="whitespace-pre-wrap rounded bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}

      {data && data.alerts.length === 0 && (
        <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">
          <CheckCircle2 className="h-5 w-5" /> All clear. The latest run worked and no quality check got worse.
        </div>
      )}

      <ul className="space-y-3">
        {alerts.map((a) => {
          const l = LEVEL[a.level]
          const Icon = l.icon
          return (
            <li key={a.id} className={`flex gap-3 rounded-lg border p-4 ${l.card}`}>
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${l.tone}`} aria-label={l.label} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-medium text-slate-900">{a.title}</p>
                  {a.at && <span className="text-xs tabular-nums text-slate-500">{formatTime(a.at)}</span>}
                </div>
                <p className="mt-0.5 text-sm text-slate-600">{a.detail}</p>
                <div className="mt-2"><AlertLink link={a.link} /></div>
              </div>
            </li>
          )
        })}
      </ul>

      {data?.notes?.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {data.notes.map((n) => <p key={n}>{n}</p>)}
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">
        <p className="flex items-center gap-2 font-medium text-slate-800"><Mail className="h-4 w-4 text-indigo-600" /> Email alerts</p>
        <p className="mt-1">
          Add email addresses on the Schedule card in Pipeline Monitoring, and Databricks emails them when a scheduled
          run fails. No mail service or extra cost is added. Runs started with Run pipeline, and quality drops, show
          here and on the bell at the top.
        </p>
      </div>
    </div>
  )
}
