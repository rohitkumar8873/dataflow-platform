import { createElement as h, useState } from 'react'
import { Trash2 } from 'lucide-react'

const BUTTON = 'rounded px-3 py-1.5 text-sm font-medium disabled:opacity-50'

// Two steps for deleting a saved config: the button loads what would go and what blocks it (nothing changes),
// then the name must be typed again. load() and remove(typed) call the backend; describe(check) lists what goes.
export default function DeleteConfigPanel({ name, buttonText, title, load, remove, describe, onDeleted }) {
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
  const close = () => {
    setCheck(null)
    setTyped('')
    setError('')
  }
  const open = () => run(async () => setCheck(await load(name)))
  const confirm = () => run(async () => {
    const out = await remove(name, typed)
    close()
    onDeleted?.(out)
  })

  if (!check) {
    return (
      <div className="flex items-center gap-3">
        <button type="button" onClick={open} disabled={busy} className={`${BUTTON} border border-red-200 text-red-700 hover:bg-red-50`}>
          <Trash2 className="mr-1 inline h-4 w-4" aria-hidden="true" />
          {busy ? 'Checking…' : buttonText}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    )
  }

  const blocked = check.blockers.length > 0
  return (
    <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm" role="region" aria-label={title}>
      <p className="font-medium text-red-800">{title} "{name}"? This can't be undone.</p>
      <ul className="list-disc space-y-1 pl-5 text-red-900">{describe(check).map((item, i) => <li key={i}>{item}</li>)}</ul>
      {blocked ? (
        <div className="space-y-1 text-red-700">
          <p className="font-medium">It can't be deleted yet:</p>
          <ul className="list-disc pl-5">{check.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      ) : (
        <label className="block space-y-1">
          <span className="block text-red-900">Type <code>{name}</code> to confirm</span>
          {h('input', {
            className: 'w-full max-w-sm rounded border border-red-300 bg-white px-3 py-1.5 text-sm',
            value: typed, onChange: (e) => setTyped(e.target.value), autoComplete: 'off',
          })}
        </label>
      )}
      {error && <p className="text-red-700">{error}</p>}
      <div className="flex gap-2">
        {!blocked && (
          <button type="button" onClick={confirm} disabled={busy || typed.trim().toLowerCase() !== name.toLowerCase()}
            className={`${BUTTON} bg-red-600 text-white hover:bg-red-700`}>
            {busy ? 'Deleting…' : 'Delete for good'}
          </button>
        )}
        <button type="button" onClick={close} disabled={busy} className={`${BUTTON} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
          Cancel
        </button>
      </div>
    </div>
  )
}
