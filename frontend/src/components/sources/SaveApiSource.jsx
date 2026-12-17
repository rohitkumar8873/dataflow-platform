import { createElement as h, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { saveApiSource } from '../../services/apiSourceService'

// Saves the plan that just worked so the API is fetched again by hand or before every scheduled pipeline run.
// The API key is not part of this: it already sits in the Databricks secret scope.
export default function SaveApiSource({ form, plan, columns, onSaved }) {
  const [incremental, setIncremental] = useState('')
  const [onSchedule, setOnSchedule] = useState(true)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(null)
  const [error, setError] = useState('')

  const save = async () => {
    setBusy(true)
    setError('')
    setSaved(null)
    try {
      const answer = await saveApiSource(form.source_name, {
        url: form.url, records_path: plan.path || '', layout: plan.layout || 'auto', keep: plan.keep || [],
        auth_header: form.auth_header || 'Authorization', incremental_column: incremental, on_schedule: onSchedule,
      })
      setSaved(answer)
      onSaved?.(answer)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3 rounded border border-emerald-100 bg-emerald-50 p-3 text-sm">
      <p className="font-medium text-emerald-900">
        <CalendarClock className="mr-1 inline h-4 w-4" aria-hidden="true" />
        Save for scheduled refresh
      </p>
      <p className="text-xs text-emerald-800">
        Keeps this URL and the records plan, so the API is fetched again before every scheduled pipeline run (set the
        schedule on Pipeline Monitoring), or with Run now below.
      </p>
      <div className="flex flex-wrap items-end gap-4">
        <label className="space-y-1">
          <span className="block text-xs font-medium text-gray-700">Only add new rows by (optional)</span>
          {h('select', {
            className: 'rounded border border-gray-300 bg-white px-2 py-1 text-sm',
            value: incremental,
            onChange: (e) => setIncremental(e.target.value),
            'aria-label': 'Incremental column',
          },
          h('option', { value: '' }, 'Every row, every time'),
          ...columns.map((c) => h('option', { key: c, value: c }, c)))}
        </label>
        <label className="flex items-center gap-2 text-gray-700">
          {h('input', { type: 'checkbox', checked: onSchedule, onChange: (e) => setOnSchedule(e.target.checked) })}
          Refresh before each scheduled pipeline run
        </label>
        <button type="button" onClick={save} disabled={busy || !form.source_name || !form.url}
          className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
          {busy ? 'Saving…' : 'Save API source'}
        </button>
      </div>
      {incremental && (
        <p className="text-xs text-gray-600">
          Each run keeps only rows whose <code>{incremental}</code> is greater than the last one seen (a time or an id
          that grows), so the same rows are not loaded twice.
        </p>
      )}
      {error && <p className="text-red-600">{error}</p>}
      {saved && <p className="text-emerald-800">Saved {saved.source_name}. It is listed under Saved API sources.</p>}
    </div>
  )
}
