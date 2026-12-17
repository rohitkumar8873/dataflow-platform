import { useNavigate } from 'react-router-dom'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { X } from 'lucide-react'
import { AXIS_TEXT, GRID, SINGLE } from '../dashboard/chartTheme'
import { formatTime } from '../../utils/monitoringFormat'
import { getRole } from '../../services/authToken'
import CheckFixPanel from './CheckFixPanel'

const axis = { tick: { fill: AXIS_TEXT, fontSize: 12 }, axisLine: false, tickLine: false }

// One check across all runs: % of rows that failed, plus the raw numbers as a table
export default function CheckDetail({ check, runs, runIndex, onClose }) {
  const navigate = useNavigate()
  const rows = runs.map((r, i) => ({
    label: formatTime(r.started_at),
    pct: check.series[i]?.failed_pct ?? null,
    failed: check.series[i]?.failed ?? null,
    passed: check.series[i]?.passed ?? null,
    selected: i === runIndex,
  }))

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4" aria-label="Check detail">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">{check.table}</p>
          <h3 className="text-lg font-semibold text-slate-900">{check.check}</h3>
          <p className="text-sm text-slate-600">
            Failed in {check.failing_runs} of {check.runs_seen} runs · pass rate {check.pass_rate ?? '–'}% overall
            {check.action ? ` · action: ${check.action}` : ''}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close check detail" className="p-1 text-slate-400 hover:text-slate-700">
          <X size={18} />
        </button>
      </div>

      <p className="mt-3 text-sm font-medium text-slate-700">Failed rows, % of rows checked</p>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" {...axis} />
            <YAxis {...axis} unit="%" width={48} />
            <Tooltip
              formatter={(v, _n, item) => [`${v}% (${item.payload.failed} of ${item.payload.failed + item.payload.passed} rows)`, 'Failed']}
            />
            <Line type="monotone" dataKey="pct" stroke={SINGLE} strokeWidth={2} connectNulls dot={{ r: 4 }} activeDot={{ r: 6 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 max-h-48 overflow-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b text-left text-slate-600">
              <th className="px-2 py-1 font-medium">Run</th>
              <th className="px-2 py-1 text-right font-medium">Failed</th>
              <th className="px-2 py-1 text-right font-medium">Passed</th>
              <th className="px-2 py-1 text-right font-medium">Failed %</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => ({ ...r, i })).reverse().map((r) => (
              <tr key={r.i} className={`border-b last:border-0 ${r.selected ? 'bg-indigo-50' : ''}`}>
                <td className="px-2 py-1 whitespace-nowrap">{r.label}</td>
                <td className="px-2 py-1 text-right tabular-nums">{r.failed ?? 'not run'}</td>
                <td className="px-2 py-1 text-right tabular-nums">{r.passed ?? ''}</td>
                <td className="px-2 py-1 text-right tabular-nums">{r.pct === null ? '' : `${r.pct}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {check.failing_runs > 0 && getRole() !== 'guest' && <CheckFixPanel key={`${check.table}/${check.check}`} source={check.table} check={check.check} />}

      <button
        type="button"
        onClick={() => navigate('/silver')}
        className="mt-3 rounded-lg border border-indigo-200 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
      >
        Edit this check on the Silver page
      </button>
    </section>
  )
}
