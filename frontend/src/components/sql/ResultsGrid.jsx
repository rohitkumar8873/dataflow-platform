import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ChartColumn, Download, Table2 } from 'lucide-react'
import ChartView from '../dashboard/ChartView'
import { chartRows, isNumeric, sortRows, toCsv } from '../../utils/sqlEditor'

const TAB = 'inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium'
const SELECT = 'rounded border border-slate-300 px-1 py-0.5 text-xs'

const show = (value) => {
  if (value === null || value === undefined) return <span className="text-slate-400">null</span>
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function download(columns, rows) {
  const blob = new Blob([toCsv(columns, rows)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: `query_result_${Date.now()}.csv` })
  a.click()
  URL.revokeObjectURL(url)
}

function QuickChart({ columns, rows }) {
  const numeric = columns.map((c, i) => [c, i]).filter(([c]) => isNumeric(c.type))
  const [type, setType] = useState('bar')
  const [label, setLabel] = useState(columns.findIndex((c) => !isNumeric(c.type)) === -1 ? 0 : columns.findIndex((c) => !isNumeric(c.type)))
  const [value, setValue] = useState(numeric[0]?.[1] ?? -1)
  if (numeric.length === 0) return <p className="p-4 text-sm text-slate-500">A chart needs at least one number column.</p>
  const data = chartRows(rows, label, value)
  return (
    <div className="space-y-2 p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <label className="flex items-center gap-1">Chart
          <select className={SELECT} value={type} onChange={(e) => setType(e.target.value)} aria-label="Chart type">
            {['bar', 'line', 'pie', 'kpi'].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1">Label
          <select className={SELECT} value={label} onChange={(e) => setLabel(Number(e.target.value))} aria-label="Label column">
            {columns.map((c, i) => <option key={i} value={i}>{c.name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1">Value (summed)
          <select className={SELECT} value={value} onChange={(e) => setValue(Number(e.target.value))} aria-label="Value column">
            {numeric.map(([c, i]) => <option key={i} value={i}>{c.name}</option>)}
          </select>
        </label>
      </div>
      <ChartView chart={{ type, agg: 'sum', metric: columns[value].name }}
        rows={type === 'kpi' ? [{ value: data.reduce((t, r) => t + r.value, 0) }] : data} />
    </div>
  )
}

export default function ResultsGrid({ result }) {
  const [view, setView] = useState('table')
  const [sort, setSort] = useState(null)
  const { columns, rows } = result
  const sorted = useMemo(() => (sort ? sortRows(rows, sort.index, sort.dir) : rows), [rows, sort])
  const sortBy = (index) =>
    setSort((s) => (s?.index !== index ? { index, dir: 'asc' } : s.dir === 'asc' ? { index, dir: 'desc' } : null))

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2">
        <button type="button" onClick={() => setView('table')}
          className={`${TAB} ${view === 'table' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600'}`}>
          <Table2 className="h-3.5 w-3.5" /> Table
        </button>
        <button type="button" onClick={() => setView('chart')}
          className={`${TAB} ${view === 'chart' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600'}`}>
          <ChartColumn className="h-3.5 w-3.5" /> Chart
        </button>
        <p className="text-xs text-slate-500">
          {result.row_count.toLocaleString()} row{result.row_count === 1 ? '' : 's'} · {(result.elapsed_ms / 1000).toFixed(1)}s
          {result.truncated && ` · showing the first ${result.max_rows.toLocaleString()} rows`}
        </p>
        <button type="button" onClick={() => download(columns, sorted)} disabled={!rows.length}
          className="ml-auto inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-50">
          <Download className="h-3.5 w-3.5" /> Download CSV
        </button>
      </div>
      {view === 'chart' ? (
        <QuickChart columns={columns} rows={rows} />
      ) : columns.length === 0 ? (
        <p className="p-4 text-sm text-slate-500">The query returned no columns.</p>
      ) : (
        <div className="max-h-[28rem] overflow-auto">
          <table className="min-w-full text-xs">
            <thead className="sticky top-0 bg-slate-50">
              <tr>
                <th className="px-2 py-1.5 text-right font-normal text-slate-400">#</th>
                {columns.map((c, i) => (
                  <th key={i} className="whitespace-nowrap px-2 py-1.5 text-left font-medium text-slate-700">
                    <button type="button" onClick={() => sortBy(i)} className="inline-flex items-center gap-1" title={c.type}>
                      {c.name}
                      {sort?.index === i && (sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((row, r) => (
                <tr key={r} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-2 py-1 text-right text-slate-400">{r + 1}</td>
                  {row.map((v, i) => (
                    <td key={i} className={`max-w-xs truncate whitespace-nowrap px-2 py-1 ${typeof v === 'number' ? 'text-right tabular-nums' : ''}`}>
                      {show(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="p-4 text-sm text-slate-500">No rows.</p>}
        </div>
      )}
    </div>
  )
}
