import { useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { RefreshCw, Search } from 'lucide-react'
import CheckDetail from '../components/quality/CheckDetail'
import { AXIS_TEXT, GRID, SINGLE } from '../components/dashboard/chartTheme'
import { getQualityHistory } from '../services/monitoringService'
import { formatRows, formatTime } from '../utils/monitoringFormat'
import {
  ACTION_STYLE, TREND_TEXT, changeAt, filterChecks, pointAt, runRows, sparkPoints, tablesOf,
} from '../utils/qualityHistory'

const RUN_CHOICES = [5, 10, 25]
const axis = { tick: { fill: AXIS_TEXT, fontSize: 12 }, axisLine: false, tickLine: false }
const MUTED = '#c7d2fe'

function Kpi({ label, children, note, tone = '' }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone || 'text-slate-900'}`}>{children}</div>
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}
    </div>
  )
}

function Sparkline({ series, runIndex }) {
  const pts = sparkPoints(series)
  const here = pts.find((p) => p.i === runIndex)
  return (
    <svg width="120" height="28" aria-hidden="true" className="overflow-visible">
      <polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={SINGLE} strokeWidth="2" />
      {here && <circle cx={here.x} cy={here.y} r="3.5" fill={SINGLE} stroke="white" strokeWidth="1.5" />}
    </svg>
  )
}

export default function QualityPage() {
  const [limit, setLimit] = useState(10)
  const [state, setState] = useState({ loading: true, data: null, error: '' })
  const [runIndex, setRunIndex] = useState(null) // null = latest run
  const [selected, setSelected] = useState(null) // "table/check"
  const [query, setQuery] = useState('')
  const [table, setTable] = useState('')
  const [onlyFailing, setOnlyFailing] = useState(false)

  useEffect(() => {
    let active = true
    getQualityHistory(limit)
      .then((data) => active && setState({ loading: false, data, error: '' }))
      .catch((e) => active && setState((s) => ({ ...s, loading: false, error: e.message })))
    return () => {
      active = false
    }
  }, [limit])

  const reload = (next = limit) => {
    setState((s) => ({ ...s, loading: true, error: '' }))
    setRunIndex(null)
    if (next !== limit) setLimit(next)
    else
      getQualityHistory(next)
        .then((data) => setState({ loading: false, data, error: '' }))
        .catch((e) => setState((s) => ({ ...s, loading: false, error: e.message })))
  }

  const data = state.data
  const runs = useMemo(() => data?.runs ?? [], [data])
  const at = runIndex ?? runs.length - 1
  const rows = useMemo(() => runRows(runs), [runs])
  const checks = useMemo(
    () => filterChecks(data?.checks ?? [], { query, table, onlyFailing, runIndex: at }),
    [data, query, table, onlyFailing, at],
  )
  const detail = (data?.checks ?? []).find((c) => `${c.table}/${c.check}` === selected)
  const run = rows[at]
  const prev = at > 0 ? rows[at - 1] : null
  const failingHere = (data?.checks ?? []).filter((c) => pointAt(c, at)?.failed > 0).length

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-slate-600">
          How every Silver quality check did across the latest pipeline runs. Click a bar to look at that run, and a
          check to see its trend. Read-only.
        </p>
        <div className="flex items-center gap-2">
          <label className="text-sm text-slate-600" htmlFor="quality-runs">Runs</label>
          <select
            id="quality-runs"
            value={limit}
            onChange={(e) => reload(Number(e.target.value))}
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
          >
            {RUN_CHOICES.map((n) => <option key={n} value={n}>last {n}</option>)}
          </select>
          <button
            type="button"
            onClick={() => reload()}
            disabled={state.loading}
            className="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw size={16} className={state.loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {state.error && <p className="whitespace-pre-wrap rounded bg-red-50 p-2 text-sm text-red-700">{state.error}</p>}
      {state.loading && !data && (
        <p className="text-sm text-slate-400">Reading the pipeline event log… The first load can take up to a minute.</p>
      )}
      {data && runs.length === 0 && <p className="rounded-lg border bg-white p-6 text-sm text-slate-600">No pipeline runs yet.</p>}
      {data && runs.length > 0 && data.checks.length === 0 && (
        <p className="rounded-lg border bg-white p-6 text-sm text-slate-600">
          No quality checks ran yet. Add checks on the Silver page (or click “Use file profile”), save, and run the pipeline.
        </p>
      )}

      {data && run && data.checks.length > 0 && (
        <>
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Kpi label="Pass rate" note={runIndex === null ? 'latest run' : run.label}>
              {run.passRate === null ? '–' : `${run.passRate}%`}
            </Kpi>
            <Kpi label="Checks failing" note={`of ${data.checks.length} checks`} tone={failingHere ? 'text-amber-600' : 'text-emerald-600'}>
              {failingHere}
            </Kpi>
            <Kpi
              label="Failed rows"
              note={prev ? `${run.failed - prev.failed >= 0 ? '+' : ''}${run.failed - prev.failed} vs the run before` : 'first run shown'}
            >
              {formatRows(run.failed)}
            </Kpi>
            <Kpi label="Dropped rows" note={`${formatRows(run.warned)} warned (kept)`}>{formatRows(run.dropped)}</Kpi>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-medium text-slate-900">Failed rows per run</h2>
              {runIndex !== null && (
                <button type="button" onClick={() => setRunIndex(null)} className="text-sm text-indigo-700 hover:underline">
                  Back to latest run
                </button>
              )}
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="label" {...axis} />
                  <YAxis {...axis} allowDecimals={false} width={48} />
                  <Tooltip
                    cursor={{ fill: 'rgba(0,0,0,0.04)' }}
                    formatter={(v, _n, item) => [`${formatRows(v)} (pass rate ${item.payload.passRate ?? '–'}%)`, 'Failed rows']}
                  />
                  <Bar dataKey="failed" radius={[4, 4, 0, 0]} onClick={(_, i) => setRunIndex(i)} className="cursor-pointer" isAnimationActive={false}>
                    {rows.map((r) => <Cell key={r.index} fill={r.index === at ? SINGLE : MUTED} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Pick a run">
              {rows.map((r) => (
                <button
                  key={r.index}
                  type="button"
                  aria-pressed={r.index === at}
                  onClick={() => setRunIndex(r.index === runs.length - 1 ? null : r.index)}
                  className={`rounded px-2 py-0.5 text-xs ${r.index === at ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <h2 className="mr-auto font-medium text-slate-900">Checks at {formatTime(runs[at].started_at)}</h2>
              <label className="flex items-center gap-2 rounded-lg border px-2 py-1">
                <Search size={14} className="text-slate-400" />
                <input aria-label="Find a check" placeholder="Find a check…" value={query} onChange={(e) => setQuery(e.target.value)} className="w-36 text-sm outline-none" />
              </label>
              <select aria-label="Table" value={table} onChange={(e) => setTable(e.target.value)} className="rounded-lg border px-2 py-1 text-sm">
                <option value="">All tables</option>
                {tablesOf(data.checks).map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <label className="flex items-center gap-1.5 text-sm text-slate-600">
                <input type="checkbox" checked={onlyFailing} onChange={(e) => setOnlyFailing(e.target.checked)} /> Only failing
              </label>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-slate-600">
                    <th className="px-2 py-1 font-medium">Table</th>
                    <th className="px-2 py-1 font-medium">Check</th>
                    <th className="px-2 py-1 font-medium">Action</th>
                    <th className="px-2 py-1 font-medium">Failed rows, all runs</th>
                    <th className="px-2 py-1 text-right font-medium">Failed</th>
                    <th className="px-2 py-1 font-medium">Change</th>
                    <th className="px-2 py-1 text-right font-medium">Pass rate</th>
                  </tr>
                </thead>
                <tbody>
                  {checks.map((c) => {
                    const key = `${c.table}/${c.check}`
                    const point = pointAt(c, at)
                    const { trend, change } = changeAt(c, at)
                    return (
                      <tr
                        key={key}
                        tabIndex={0}
                        aria-selected={key === selected}
                        onClick={() => setSelected(key === selected ? null : key)}
                        onKeyDown={(e) => e.key === 'Enter' && setSelected(key === selected ? null : key)}
                        className={`cursor-pointer border-b last:border-0 hover:bg-slate-50 ${key === selected ? 'bg-indigo-50' : ''}`}
                      >
                        <td className="px-2 py-1.5 text-slate-600">{c.table}</td>
                        <td className="px-2 py-1.5 font-medium text-slate-900">{c.check}</td>
                        <td className="px-2 py-1.5">
                          {c.action ? <span className={`rounded px-1.5 py-0.5 text-xs ring-1 ${ACTION_STYLE[c.action] ?? ''}`}>{c.action}</span> : <span className="text-xs text-slate-400">–</span>}
                        </td>
                        <td className="px-2 py-1.5"><Sparkline series={c.series} runIndex={at} /></td>
                        <td className={`px-2 py-1.5 text-right tabular-nums ${point?.failed ? 'font-medium text-amber-700' : ''}`}>
                          {point ? `${formatRows(point.failed)} (${point.failed_pct ?? 0}%)` : 'not run'}
                        </td>
                        <td className={`px-2 py-1.5 text-xs ${trend === 'up' ? 'text-red-700' : trend === 'down' ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {TREND_TEXT[trend](change)}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{c.pass_rate ?? '–'}%</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {checks.length === 0 && <p className="p-2 text-sm text-slate-500">No checks match.</p>}
            </div>
          </section>

          {detail && <CheckDetail check={detail} runs={runs} runIndex={at} onClose={() => setSelected(null)} />}
        </>
      )}
    </div>
  )
}
