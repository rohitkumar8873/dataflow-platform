import { useEffect, useState } from 'react'
import { Loader2, Square } from 'lucide-react'
import { PIPELINE_EVENT, getBronzeStatus, stopBronzePipeline } from '../../services/bronzeService'
import { getRole } from '../../services/authToken'

// Header bar on every page: shows when the pipeline is running and lets the user stop it.
// Databricks cannot pause a running pipeline, only stop it; the next run carries on from the same checkpoints.
// The status call is a cheap REST call (no SQL warehouse): every 5 s while a run is active, every 60 s otherwise,
// and not at all while the browser tab is hidden.
export const ALERTS_REFRESH_EVENT = 'dataflow:alerts-refresh'
const ACTIVE_MS = 5000
const IDLE_MS = 60000
const ENDED_MS = 15000

const elapsed = (since, now) => {
  const s = Math.max(0, Math.round((now - since) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export default function PipelineStatusBar() {
  const [run, setRun] = useState(null) // { updateId, state, since } while active
  const [ended, setEnded] = useState('') // final state for a short while after a run ends
  const [confirm, setConfirm] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let cancelled = false
    let timer
    let endTimer
    let wasActive = false
    const next = (ms) => {
      clearTimeout(timer)
      timer = setTimeout(poll, ms)
    }
    async function poll() {
      if (document.hidden) return next(ACTIVE_MS)
      try {
        const result = await getBronzeStatus()
        if (cancelled) return
        const u = result.update
        const active = Boolean(u?.is_active)
        setNow(Date.now())
        if (active) {
          setRun({ updateId: u.update_id, state: u.state, since: u.creation_time })
          setEnded('')
        } else {
          setRun(null)
          setStopping(false)
          setConfirm(false)
          if (wasActive && u?.state) {
            setEnded(u.state)
            clearTimeout(endTimer)
            endTimer = setTimeout(() => !cancelled && setEnded(''), ENDED_MS)
            window.dispatchEvent(new Event(ALERTS_REFRESH_EVENT)) // a finished run can change the alerts
          }
        }
        wasActive = active
        next(active ? ACTIVE_MS : IDLE_MS)
      } catch {
        if (!cancelled) setRun(null) // not deployed yet, or the backend is asleep: stay quiet
        next(IDLE_MS * 2)
      }
    }
    poll()
    const check = () => poll()
    window.addEventListener(PIPELINE_EVENT, check)
    document.addEventListener('visibilitychange', check)
    return () => {
      cancelled = true
      clearTimeout(timer)
      clearTimeout(endTimer)
      window.removeEventListener(PIPELINE_EVENT, check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  const stop = async () => {
    setStopping(true)
    setError('')
    try {
      await stopBronzePipeline()
      setRun((r) => (r ? { ...r, state: 'STOPPING' } : r))
    } catch (e) {
      setError(e.message)
      setStopping(false)
    } finally {
      setConfirm(false)
    }
  }

  if (!run) {
    if (!ended) return null
    const tone = ended === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
      : ended === 'FAILED' ? 'bg-red-50 text-red-700 ring-red-200' : 'bg-slate-100 text-slate-700 ring-slate-200'
    return <span role="status" className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ${tone}`}>Pipeline run {ended}</span>
  }

  const guest = getRole() === 'guest'
  const isStopping = stopping || run.state === 'STOPPING'
  return (
    <div role="status" aria-label="Pipeline status" className="flex items-center gap-2 rounded-full bg-blue-50 py-1 pl-3 pr-1 text-xs text-blue-800 ring-1 ring-blue-200">
      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      <span className="font-medium">{isStopping ? 'Stopping pipeline…' : 'Pipeline running'}</span>
      <span className="tabular-nums text-blue-600">{run.state}{run.since ? ` · ${elapsed(run.since, now)}` : ''}</span>
      {error && <span className="text-red-700">{error}</span>}
      {!guest && !isStopping && !confirm && (
        <button type="button" onClick={() => setConfirm(true)} className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-medium text-red-700 ring-1 ring-red-200 hover:bg-red-50">
          <Square className="h-3 w-3 fill-current" aria-hidden="true" /> Stop
        </button>
      )}
      {confirm && (
        <span className="flex items-center gap-2 rounded-full bg-white px-2.5 py-1 text-slate-700 ring-1 ring-red-200">
          Stop this run? Tables keep what finished runs wrote.
          <button type="button" onClick={stop} className="font-semibold text-red-700 underline">Yes, stop</button>
          <button type="button" onClick={() => setConfirm(false)} className="underline">Cancel</button>
        </span>
      )}
    </div>
  )
}
