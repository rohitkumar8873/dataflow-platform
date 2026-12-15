import { useEffect, useState } from 'react'
import RunDetail from '../monitoring/RunDetail'
import { getRun } from '../../services/monitoringService'

// Run details in a side panel on the same page (tables, rows, expectations), like Silver and Gold
function RunDetailsDrawer({ open, updateId, onClose, errors = [] }) {
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState({ key: '', run: null, error: '' })
  const key = `${updateId}:${version}`

  useEffect(() => {
    if (!open || !updateId) return undefined
    let active = true
    getRun(updateId)
      .then((run) => active && setResult({ key, run, error: '' }))
      .catch((err) => active && setResult({ key, run: null, error: err.message }))
    return () => {
      active = false
    }
  }, [open, updateId, key])

  if (!open) return null
  const loading = result.key !== key

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30" onClick={onClose}>
      <aside className="h-full w-full max-w-2xl overflow-y-auto bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-800">Run details</h2>
          <div className="flex gap-2">
            <button type="button" onClick={() => setVersion((v) => v + 1)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Refresh</button>
            <button type="button" onClick={onClose}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Close</button>
          </div>
        </div>
        {errors.length > 0 && (
          <div className="mb-4 space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {errors.map((message, i) => <p key={i} className="break-words">{message}</p>)}
          </div>
        )}
        <RunDetail loading={loading} error={loading ? null : result.error || null} run={loading ? null : result.run} />
      </aside>
    </div>
  )
}

export default RunDetailsDrawer
