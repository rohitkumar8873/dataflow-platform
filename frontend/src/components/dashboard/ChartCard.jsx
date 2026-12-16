import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { getChartData } from '../../services/dashboardService'
import { downloadCsv, downloadPng } from '../../utils/chartExport'
import ChartView, { DataTable } from './ChartView'

const DRAWN = ['bar', 'line', 'pie'] // charts drawn as SVG, so they can be saved as PNG

// One chart on the dashboard: loads its own data, then draws it.
// `refreshKey` changes when the user clicks Refresh, which reloads every card.
// `data` ({ rows, error }) is given on a shared dashboard, where all charts come in one answer.
export default function ChartCard({ chart, refreshKey, onEdit, onRemove, data }) {
  const [result, setResult] = useState({ key: '', rows: null, error: '' })
  const [showTable, setShowTable] = useState(false)
  const [exportError, setExportError] = useState('')
  const drawing = useRef(null)
  const spec = JSON.stringify(chart) // reload when any setting changes
  const requestKey = `${spec}|${refreshKey}`

  // setState only inside the promise callbacks, never directly in the effect body
  useEffect(() => {
    if (data) return undefined
    let active = true
    getChartData(JSON.parse(spec))
      .then((data) => active && setResult({ key: requestKey, rows: data.rows, error: '' }))
      .catch((e) => active && setResult({ key: requestKey, rows: null, error: e.message }))
    return () => {
      active = false
    }
  }, [spec, requestKey, data])

  // A result for an older request (before an edit or Refresh) counts as "still loading"
  const isCurrent = result.key === requestKey
  const rows = data ? data.rows : isCurrent ? result.rows : null
  const error = data ? data.error || '' : isCurrent ? result.error : ''

  const savePng = () => {
    setExportError('')
    downloadPng(chart, rows, drawing.current?.querySelector('.recharts-wrapper > svg.recharts-surface')).catch((e) => setExportError(e.message))
  }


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
        <div className="flex flex-wrap justify-end gap-2 text-xs">
          {rows && (
            <button type="button" className="inline-flex items-center gap-0.5 text-gray-500 hover:text-gray-900" onClick={() => downloadCsv(chart, rows)} title="Download the data as CSV">
              <Download className="h-3 w-3" /> CSV
            </button>
          )}
          {rows && rows.length > 0 && DRAWN.includes(chart.type) && !showTable && (
            <button type="button" className="inline-flex items-center gap-0.5 text-gray-500 hover:text-gray-900" onClick={savePng} title="Download the chart as an image">
              <Download className="h-3 w-3" /> PNG
            </button>
          )}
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
      {exportError && <p className="rounded bg-red-50 p-2 text-xs text-red-700">{exportError}</p>}
      {!error && !rows && <p className="py-10 text-center text-sm text-gray-400">Loading…</p>}
      {rows &&
        (showTable ? (
          <DataTable rows={rows} metricLabel={`${chart.agg}(${chart.metric})`} />
        ) : (
          <div ref={drawing}><ChartView chart={chart} rows={rows} /></div>
        ))}
    </div>
  )
}