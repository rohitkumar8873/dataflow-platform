import { useEffect, useState } from 'react'
import RunDetail from '../components/monitoring/RunDetail'
import StatusBadge from '../components/monitoring/StatusBadge'
import ScheduleCard from '../components/schedule/ScheduleCard'
import { getRun, getRuns } from '../services/monitoringService'
import { FINISHED_STATES, formatDuration, formatRows, formatTime } from '../utils/monitoringFormat'

const LIMIT = 10

function Kpi({ label, children, note }) {
  return (
    <div className="rounded-lg border bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-gray-900">{children}</div>
      {note && <p className="mt-1 text-xs text-gray-500">{note}</p>}
    </div>
  )
}

export default function MonitoringPage() {
  const [runs, setRuns] = useState({ loading: true, data: null, error: '' })
  const [selectedId, setSelectedId] = useState(null)
  const [detail, setDetail] = useState({ id: null, data: null, error: '' })

  // Once: the latest runs
  useEffect(() => {
    let active = true
    getRuns(LIMIT)
      .then((data) => active && setRuns({ loading: false, data, error: '' }))
      .catch((e) => active && setRuns({ loading: false, data: null, error: e.message }))
    return () => {
      active = false
    }
  }, [])

  // Whenever a run is selected: its per-table detail
  useEffect(() => {
    if (!selectedId) return undefined
    let active = true
    getRun(selectedId)
      .then((data) => active && setDetail({ id: selectedId, data, error: '' }))
      .catch((e) => active && setDetail({ id: selectedId, data: null, error: e.message }))
    return () => {
      active = false
    }
  }, [selectedId])

  const refresh = () => {
    setRuns((r) => ({ ...r, loading: true, error: '' }))
    getRuns(LIMIT)
      .then((data) => setRuns({ loading: false, data, error: '' }))
      .catch((e) => setRuns((r) => ({ ...r, loading: false, error: e.message })))
  }

  const list = runs.data?.runs ?? []
  const latest = list[0]
  const finished = list.filter((r) => FINISHED_STATES.includes(r.state))
  const succeeded = finished.filter((r) => r.state === 'COMPLETED').length
  const durations = list.map((r) => r.duration_seconds).filter((d) => d !== null && d !== undefined)
  const avgDuration = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null
  const selected = list.find((r) => r.update_id === selectedId)
  const detailLoading = Boolean(selectedId) && detail.id !== selectedId

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <p className="text-gray-600">
          Schedule, run history and data quality for the pipeline that builds your Bronze, Silver and Gold tables. Only
          the schedule card changes anything: it creates or updates a Databricks job that starts the pipeline.
        </p>
        <button
          type="button"
          className="shrink-0 rounded border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          disabled={runs.loading}
          onClick={refresh}
        >
          {runs.loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      <ScheduleCard />

      {runs.error && <p className="whitespace-pre-wrap rounded bg-red-50 p-2 text-sm text-red-700">{runs.error}</p>}
      {runs.loading && !runs.data && (
        <p className="text-sm text-gray-400">
          Reading the pipeline event log… The first load can take up to a minute while the SQL warehouse starts.
        </p>
      )}

      {runs.data && (
        <>
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Kpi label="Latest run" note={latest ? formatTime(latest.started_at) : 'No runs yet'}>
              {latest ? <StatusBadge status={latest.state} /> : '—'}
            </Kpi>
            <Kpi label="Success rate" note={`last ${finished.length} finished runs`}>
              {finished.length ? `${succeeded} / ${finished.length}` : '—'}
            </Kpi>
            <Kpi label="Avg duration" note={`over ${durations.length} runs`}>
              {formatDuration(avgDuration)}
            </Kpi>
            <Kpi label="Rows in latest run" note={latest ? `${formatRows(latest.quarantined_rows)} quarantined` : ''}>
              {latest ? formatRows(latest.rows_written) : '—'}
            </Kpi>
          </section>

          <section className="rounded-lg border bg-white p-4">
            <h2 className="mb-3 font-medium text-gray-900">Recent runs</h2>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-gray-600">
                    <th className="px-2 py-1 font-medium">Started</th>
                    <th className="px-2 py-1 font-medium">Status</th>
                    <th className="px-2 py-1 text-right font-medium">Duration</th>
                    <th className="px-2 py-1 text-right font-medium">Rows written</th>
                    <th className="px-2 py-1 text-right font-medium">Quarantined</th>
                    <th className="px-2 py-1 text-right font-medium">Errors</th>
                    <th className="px-2 py-1 font-medium">Trigger</th>
                    <th className="px-2 py-1" />
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr
                      key={r.update_id}
                      className={`border-b last:border-0 ${r.update_id === selectedId ? 'bg-indigo-50' : ''}`}
                    >
                      <td className="px-2 py-1 whitespace-nowrap">{formatTime(r.started_at)}</td>
                      <td className="px-2 py-1">
                        <StatusBadge status={r.state} />
                      </td>
                      <td className="px-2 py-1 text-right tabular-nums">
                        {FINISHED_STATES.includes(r.state) ? formatDuration(r.duration_seconds) : 'running…'}
                      </td>
                      <td className="px-2 py-1 text-right tabular-nums">{formatRows(r.rows_written)}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{formatRows(r.quarantined_rows)}</td>
                      <td className={`px-2 py-1 text-right tabular-nums ${r.error_count ? 'font-medium text-red-700' : ''}`}>
                        {r.error_count}
                      </td>
                      <td className="px-2 py-1 text-xs text-gray-500">
                        {r.cause}
                        {r.full_refresh ? ' · full refresh' : ''}
                      </td>
                      <td className="px-2 py-1 text-right">
                        <button
                          type="button"
                          className="text-xs font-medium text-indigo-600 hover:underline"
                          onClick={() => setSelectedId(r.update_id)}
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {list.length === 0 && <p className="p-2 text-sm text-gray-400">The pipeline has not run yet.</p>}
            </div>
          </section>

          {selectedId && (
            <section className="rounded-lg border bg-white p-4">
              <h2 className="mb-3 font-medium text-gray-900">
                Run details{selected ? ` · ${formatTime(selected.started_at)}` : ''}
              </h2>
              <RunDetail
                loading={detailLoading}
                error={detail.id === selectedId ? detail.error : ''}
                run={detail.id === selectedId ? detail.data : null}
              />
            </section>
          )}
        </>
      )}
    </div>
  )
}