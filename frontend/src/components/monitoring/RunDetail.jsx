// One run in detail: error messages, then rows and data quality per table.
import { formatRows } from '../../utils/monitoringFormat'
import StatusBadge from './StatusBadge'

function Expectations({ items }) {
  if (items.length === 0) return <span className="text-gray-400">—</span>
  return (
    <ul className="space-y-0.5">
      {items.map((e) => (
        <li key={e.name} className={e.failed_records > 0 ? 'text-red-700' : 'text-gray-700'}>
          {e.name}: {formatRows(e.passed_records)} passed, {formatRows(e.failed_records)} failed
        </li>
      ))}
    </ul>
  )
}

export default function RunDetail({ loading, error, run }) {
  if (loading) return <p className="text-sm text-gray-400">Loading run details…</p>
  if (error) return <p className="whitespace-pre-wrap rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>
  if (!run) return null

  return (
    <div className="space-y-4">
      {run.errors.length > 0 && (
        <div className="space-y-2 rounded bg-red-50 p-3">
          <p className="text-sm font-medium text-red-800">
            {run.error_count} error{run.error_count === 1 ? '' : 's'} in this run
          </p>
          {run.errors.map((message, i) => (
            <p key={i} className="whitespace-pre-wrap font-mono text-xs text-red-700">
              {message}
            </p>
          ))}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b text-left text-gray-600">
              <th className="px-2 py-1 font-medium">Table</th>
              <th className="px-2 py-1 font-medium">Status</th>
              <th className="px-2 py-1 text-right font-medium">Rows written</th>
              <th className="px-2 py-1 text-right font-medium">Dropped</th>
              <th className="px-2 py-1 text-right font-medium">Warned</th>
              <th className="px-2 py-1 font-medium">Expectations</th>
            </tr>
          </thead>
          <tbody>
            {run.tables.map((t) => (
              <tr key={t.table} className="border-b align-top last:border-0">
                <td className="px-2 py-1 font-mono text-xs">
                  {t.table}
                  {t.is_quarantine && (
                    <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 font-sans text-amber-800">quarantine</span>
                  )}
                </td>
                <td className="px-2 py-1">
                  <StatusBadge status={t.status} />
                </td>
                <td className="px-2 py-1 text-right tabular-nums">{formatRows(t.rows_written)}</td>
                <td className="px-2 py-1 text-right tabular-nums">{formatRows(t.dropped_records)}</td>
                <td className="px-2 py-1 text-right tabular-nums">{formatRows(t.warned_records)}</td>
                <td className="px-2 py-1 text-xs">
                  <Expectations items={t.expectations} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {run.tables.length === 0 && <p className="p-2 text-sm text-gray-400">No table activity recorded for this run.</p>}
      </div>
    </div>
  )
}