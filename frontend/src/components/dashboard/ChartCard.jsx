import { useEffect, useState } from 'react'
import { getChartData } from '../../services/dashboardService'
import ChartView, { DataTable } from './ChartView'

// One chart on the dashboard: loads its own data, then draws it.
// `refreshKey` changes when the user clicks Refresh, which reloads every card.
export default function ChartCard({ chart, refreshKey, onEdit, onRemove }) {
  const [result, setResult] = useState({ key: '', rows: null, error: '' })
  const [showTable, setShowTable] = useState(false)
  const spec = JSON.stringify(chart) // reload when any setting changes
  const requestKey = `${spec}|${refreshKey}`

  // setState only inside the promise callbacks, never directly in the effect body
  useEffect(() => {
    let active = true
    getChartData(JSON.parse(spec))
      .then((data) => active && setResult({ key: requestKey, rows: data.rows, error: '' }))
      .catch((e) => active && setResult({ key: requestKey, rows: null, error: e.message }))
    return () => {
      active = false
    }
  }, [spec, requestKey])

  // A result for an older request (before an edit or Refresh) counts as "still loading"
  const isCurrent = result.key === requestKey
  const rows = isCurrent ? result.rows : null
  const error = isCurrent ? result.error : ''


  const canShowTable = rows && chart.type !== 'kpi' && chart.type !== 'table'

  return (
    <div className="rounded-lg border bg-white p-4">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-gray-900">{chart.title}</h3>
          <p className="text-xs text-gray-500">
            {chart.table}
            {chart.dimension ? ` · by ${chart.dimension}` : ''}
          </p>
        </div>
        <div className="flex gap-2 text-xs">
          {canShowTable && (
            <button type="button" className="text-gray-500 hover:text-gray-900" onClick={() => setShowTable(!showTable)}>
              {showTable ? 'Chart' : 'Table'}
            </button>
          )}
          {onEdit && (
            <button type="button" className="text-indigo-600 hover:underline" onClick={onEdit}>
              Edit
            </button>
          )}
          {onRemove && (
            <button type="button" className="text-gray-400 hover:text-red-600" onClick={onRemove}>
              Remove
            </button>
          )}
        </div>
      </div>

      {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      {!error && !rows && <p className="py-10 text-center text-sm text-gray-400">Loading…</p>}
      {rows &&
        (showTable ? (
          <DataTable rows={rows} metricLabel={`${chart.agg}(${chart.metric})`} />
        ) : (
          <ChartView chart={chart} rows={rows} />
        ))}
    </div>
  )
}