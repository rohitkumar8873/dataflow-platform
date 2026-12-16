import { createElement as h, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { deleteSource, getDeleteCheck } from '../../services/sourceService'

const BUTTON = 'rounded px-3 py-1.5 text-sm font-medium disabled:opacity-50'

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

// Two steps: "Delete source…" loads what would be removed (nothing changes yet), then the name must be typed again.
export default function DeleteSourcePanel({ sourceName, onDeleted }) {
  const [check, setCheck] = useState(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (work) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const open = () => run(async () => setCheck(await getDeleteCheck(sourceName)))
  const confirm = () => run(async () => onDeleted?.(await deleteSource(sourceName, typed)))
  const close = () => {
    setCheck(null)
    setTyped('')
    setError('')
  }

  if (!check) {
    return (
      <div className="flex items-center gap-3">
        <button type="button" onClick={open} disabled={busy}
          className={`${BUTTON} border border-red-200 text-red-700 hover:bg-red-50`}>
          <Trash2 className="mr-1 inline h-4 w-4" aria-hidden="true" />
          {busy ? 'Checking…' : 'Delete source…'}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    )
  }

  const blocked = check.blockers.length > 0
  return (
    <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm" role="region" aria-label="Delete source">
      <p className="font-medium text-red-800">Delete "{check.source_name}"? This can't be undone.</p>
      <ul className="list-disc space-y-1 pl-5 text-red-900">
        <li>{check.files} landed file(s), {formatBytes(check.bytes)}, in <code className="break-all">{check.landing_dir}</code></li>
        <li>The upload history rows for this source</li>
        {check.bronze_table
          ? <li>The Bronze setup. The table <code>{check.bronze_table}</code> is removed the next time the pipeline runs.</li>
          : <li>No Bronze setup exists for it.</li>}
        <li>A saved API key for it, if there is one</li>
      </ul>
      {blocked ? (
        <div className="space-y-1 text-red-700">
          <p className="font-medium">It can't be deleted yet:</p>
          <ul className="list-disc pl-5">{check.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      ) : (
        <label className="block space-y-1">
          <span className="block text-red-900">Type <code>{check.source_name}</code> to confirm</span>
          {h('input', {
            className: 'w-full max-w-sm rounded border border-red-300 px-3 py-1.5 text-sm',
            value: typed, onChange: (e) => setTyped(e.target.value), autoComplete: 'off',
          })}
        </label>
      )}
      {error && <p className="text-red-700">{error}</p>}
      <div className="flex gap-2">
        {!blocked && (
          <button type="button" onClick={confirm} disabled={busy || typed.trim().toLowerCase() !== check.source_name}
            className={`${BUTTON} bg-red-600 text-white hover:bg-red-700`}>
            {busy ? 'Deleting…' : 'Delete for good'}
          </button>
        )}
        <button type="button" onClick={close} disabled={busy}
          className={`${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
          Cancel
        </button>
      </div>
    </div>
  )
}
