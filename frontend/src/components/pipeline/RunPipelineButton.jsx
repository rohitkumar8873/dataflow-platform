import { useEffect, useRef, useState } from 'react'
import { Play, RefreshCw, X } from 'lucide-react'
import RunDetail from '../monitoring/RunDetail'
import { getBronzeStatus, runBronzePipeline } from '../../services/bronzeService'
import { getRun } from '../../services/monitoringService'

// One pipeline builds Bronze, Silver and Gold, so Silver and Gold reuse the Bronze run + status API.
// Incremental run only: full refresh stays on the Bronze page behind its confirm dialog.
// Live status: Databricks pipelines API (cheap), polled every 5s only while a run is active.
// Per-table details: event log via the SQL warehouse (slow), loaded only on open / Refresh / run end.
const POLL_MS = 5000
const ACTIVE_TONE = 'border-blue-200 bg-blue-50 text-blue-700'
const TONES = {
  COMPLETED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  FAILED: 'border-red-200 bg-red-50 text-red-700',
}
const IDLE_TONE = 'border-gray-200 bg-gray-50 text-gray-600'

function formatElapsed(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function RunPipelineButton() {
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [live, setLive] = useState(null) // { updateId, state, active, checkedAt, elapsed, errors }
  const [pollKey, setPollKey] = useState(0) // bump to check the status again
  const [showDetails, setShowDetails] = useState(false)
  const [detailKey, setDetailKey] = useState(0) // bump to reload the per-table details
  const [detail, setDetail] = useState({ key: '', data: null, error: '' })
  const wasActive = useRef(false)

  // Live status
  useEffect(() => {
    let cancelled = false
    let timer
    async function poll() {
      try {
        const result = await getBronzeStatus()
        if (cancelled) return
        const update = result.update
        const active = Boolean(update?.is_active)
        const now = Date.now()
        setLive({
          updateId: update?.update_id || null,
          state: update?.state || result.pipeline_state || 'IDLE',
          active,
          checkedAt: new Date(now).toLocaleTimeString(),
          elapsed: active && update?.creation_time ? formatElapsed(now - update.creation_time) : null,
          errors: result.errors || [],
        })
        setError('')
        if (wasActive.current && !active) setDetailKey((k) => k + 1) // run just ended: refresh details once
        wasActive.current = active
        if (active) timer = setTimeout(poll, POLL_MS)
      } catch (err) {
        if (!cancelled) setError(err.message)
      }
    }
    poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [pollKey])

  // Per-table details, only while the panel is open
  const updateId = live?.updateId
  const wantedKey = showDetails && updateId ? `${updateId}:${detailKey}` : ''
  useEffect(() => {
    if (!wantedKey) return undefined
    let active = true
    getRun(updateId)
      .then((data) => active && setDetail({ key: wantedKey, data, error: '' }))
      .catch((e) => active && setDetail({ key: wantedKey, data: null, error: e.message }))
    return () => {
      active = false
    }
  }, [wantedKey, updateId])
  const detailLoading = Boolean(wantedKey) && detail.key !== wantedKey
  const shown = detail.key.split(':')[0] === updateId ? detail : { data: null, error: '' }

  async function run() {
    setStarting(true)
    setError('')
    try {
      await runBronzePipeline(false)
      setPollKey((k) => k + 1)
    } catch (err) {
      setError(err?.message || 'Could not start the pipeline.')
    } finally {
      setStarting(false)
    }
  }

  function refresh() {
    setPollKey((k) => k + 1)
    if (showDetails) setDetailKey((k) => k + 1)
  }

  const tone = live?.active ? ACTIVE_TONE : TONES[live?.state] || IDLE_TONE

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={run}
          disabled={starting || live?.active}
          title="Runs the saved rules for Bronze, Silver and Gold"
          className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <Play className="h-4 w-4" /> {starting ? 'Starting…' : live?.active ? 'Running…' : 'Run pipeline'}
        </button>
        {live && (
          <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${tone}`}>
            {live.active && <span className="h-2 w-2 animate-pulse rounded-full bg-blue-500" />}
            Pipeline: {live.state}
            {live.elapsed ? ` · ${live.elapsed}` : ''}
          </span>
        )}
        <button
          type="button"
          onClick={refresh}
          title="Check the pipeline status now"
          className="inline-flex items-center gap-1 rounded border border-gray-300 bg-white px-2 py-1 text-xs text-gray-600 hover:bg-gray-50"
        >
          <RefreshCw className="h-3 w-3" /> Refresh
        </button>
        {live?.updateId && (
          <button type="button" onClick={() => setShowDetails(true)} className="text-xs text-indigo-700 underline">
            Details
          </button>
        )}
        {live && <span className="text-xs text-gray-500">checked {live.checkedAt}</span>}
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>

      {showDetails && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={() => setShowDetails(false)}>
          <div
            className="h-full w-full max-w-4xl space-y-4 overflow-y-auto bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">
                Pipeline run{' '}
                <span className={`ml-2 rounded-full border px-2 py-0.5 text-xs font-medium ${tone}`}>
                  {live?.state}
                  {live?.elapsed ? ` · ${live.elapsed}` : ''}
                </span>
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={refresh}
                  className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 text-xs text-gray-600 hover:bg-gray-50"
                >
                  <RefreshCw className="h-3 w-3" /> Refresh
                </button>
                <button type="button" onClick={() => setShowDetails(false)} title="Close" className="rounded p-1 hover:bg-gray-100">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            {live?.errors?.length > 0 && (
              <div className="space-y-1 rounded bg-red-50 p-3 font-mono text-xs text-red-700">
                {live.errors.map((e, i) => (
                  <p key={i}>{e}</p>
                ))}
              </div>
            )}
            {live?.active && (
              <p className="text-xs text-gray-500">
                Table rows fill in as the run progresses. Click Refresh to update them (each refresh reads the event log).
              </p>
            )}
            {detailLoading && <p className="text-sm text-gray-500">Loading table details… (first load can take ~15s)</p>}
            <RunDetail loading={detailLoading} error={shown.error} run={shown.data} />
          </div>
        </div>
      )}
    </>
  )
}

export default RunPipelineButton
