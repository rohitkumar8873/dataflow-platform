import { useState } from 'react'
 
// Same limit as the backend (ColumnRule.date_formats max_length=5)
const MAX_FORMATS = 5
const CUSTOM = '__custom'
const field = 'w-full rounded border border-gray-300 px-2 py-1 text-sm'
 
const toList = (text) =>
  text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
 
// Pick one or more date formats from a dropdown. Formats are tried in the order shown (1, 2, ...).
// The value stays a comma-separated string, so silverRules.js doesn't change.
export default function DateFormatPicker({ value, examples, onChange }) {
  const [showCustom, setShowCustom] = useState(false)
  const [custom, setCustom] = useState('')
  const selected = toList(value)
 
  const save = (list) => onChange(list.join(', '))
  const add = (format) => {
    const f = format.trim()
    if (f && !selected.includes(f) && selected.length < MAX_FORMATS) save([...selected, f])
  }
  const remove = (format) => save(selected.filter((f) => f !== format))
 
  const onPick = (e) => {
    if (e.target.value === CUSTOM) setShowCustom(true)
    else add(e.target.value)
  }
 
  const addCustom = () => {
    add(custom)
    setCustom('')
    setShowCustom(false)
  }
 
  return (
    <div className="min-w-48 space-y-1">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {selected.map((format, i) => (
            <span
              key={format}
              className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700"
            >
              <span className="text-indigo-400">{i + 1}.</span>
              {format}
              <button
                type="button"
                className="text-indigo-400 hover:text-red-600"
                aria-label={`Remove ${format}`}
                onClick={() => remove(format)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
 
      {selected.length < MAX_FORMATS && (
        <select className={field} value="" onChange={onPick}>
          <option value="">+ Add format…</option>
          {examples
            .filter((f) => !selected.includes(f))
            .map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          <option value={CUSTOM}>Custom…</option>
        </select>
      )}
 
      {showCustom && (
        <div className="flex gap-1">
          <input
            className={field}
            placeholder="e.g. dd-MMM-yyyy"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
          />
          <button type="button" className="rounded bg-indigo-600 px-2 text-xs text-white" onClick={addCustom}>
            Add
          </button>
        </div>
      )}
    </div>
  )
}
 