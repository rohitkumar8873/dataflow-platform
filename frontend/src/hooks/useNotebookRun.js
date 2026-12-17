import { useEffect, useRef, useState } from 'react'
import { getNotebookRun } from '../services/apiSourceService'

const POLL_MS = 4000

// Follows one api_to_table notebook run until it is done. start(run) with the answer of the call that started it.
export function useNotebookRun({ onDone, pollMs = POLL_MS } = {}) {
  const [run, setRun] = useState(null)
  const [error, setError] = useState('')
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  }, [onDone])

  const runId = run && !run.done ? run.run_id : null
  useEffect(() => {
    if (!runId) return undefined
    let active = true
    const timer = setInterval(async () => {
      try {
        const latest = await getNotebookRun(runId)
        if (!active) return
        setRun(latest)
        if (latest.done && latest.ok) done.current?.(latest.output)
      } catch (e) {
        if (active) setError(e.message)
      }
    }, pollMs)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [runId, pollMs])

  const start = (started) => {
    setError('')
    setRun(started)
    if (started?.done && started.ok) done.current?.(started.output)
  }
  return { run, running: Boolean(runId), error, start, clear: () => setRun(null) }
}
