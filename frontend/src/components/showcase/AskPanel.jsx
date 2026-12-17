import { createElement as h, useEffect, useState } from 'react'
import { getAskSettings, rotateAskKey, saveAskSettings, turnOffAsk } from '../../services/showcaseService'

const button = 'rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50'

// Turn on the "Ask the data" box of the website: visitors ask questions about the Gold tables picked here,
// and each answer is drawn as a chart on the page. Read-only SQL, row and time limits, and a daily cap.
export default function AskPanel({ readOnly }) {
  const [state, setState] = useState(null)
  const [tables, setTables] = useState([])
  const [limit, setLimit] = useState(100)
  const [busy, setBusy] = useState('loading')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const apply = (data) => {
    setState(data)
    setTables(data.tables)
    setLimit(data.daily_limit)
  }

  useEffect(() => {
    let active = true
    getAskSettings()
      .then((data) => active && apply(data))
      .catch((e) => active && setError(e.message))
      .finally(() => active && setBusy(''))
    return () => {
      active = false
    }
  }, [])

  async function act(kind, work, done) {
    setBusy(kind)
    setError('')
    setNotice('')
    try {
      apply(await work())
      setNotice(done)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  if (!state) return <p className="text-sm text-slate-500">{error || 'Loading…'}</p>
  const toggle = (name) => setTables((t) => (t.includes(name) ? t.filter((x) => x !== name) : [...t, name]))
  const [low, high] = state.limits.daily

  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-600">
        Adds a question box to the website. Visitors ask in plain English; AI writes one read-only query on the Gold
        tables you tick, and the answer is drawn as a number, bar chart, line chart or table that builds up a small
        dashboard on the page. Visitors never see Silver data, credentials or other tables.
      </p>
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
        Cost: every question uses your Databricks AI model endpoint and SQL warehouse. On Free Edition that counts
        toward your daily usage limit; on a paid workspace it is billed. The site is public, so keep the daily limit
        low. Each visitor can ask {state.limits.per_visitor_per_minute} questions a minute and
        {' '}{state.limits.per_visitor_per_day} a day, and answers have at most {state.limits.max_rows} rows.
      </p>
      <p>
        Status: <b>{state.enabled ? 'On' : 'Off'}</b>
        {state.enabled && <> · {state.used_today} of {state.daily_limit} questions used today</>}
      </p>
      <fieldset className="space-y-1" disabled={readOnly}>
        <legend className="font-medium">Gold tables visitors can ask about</legend>
        {state.available.length === 0 && <p className="text-slate-500">No Gold table is built yet. Run the pipeline first.</p>}
        {state.available.map((name) => (
          <label key={name} className="flex items-center gap-2">
            {h('input', { type: 'checkbox', checked: tables.includes(name), onChange: () => toggle(name) })}
            <code>{name}</code>
          </label>
        ))}
      </fieldset>
      <label className="block max-w-xs space-y-1">
        <span className="font-medium">Questions per day for the whole site ({low} to {high})</span>
        {h('input', { type: 'number', min: low, max: high, value: limit, disabled: readOnly,
          className: 'w-full rounded border border-slate-300 px-3 py-2', onChange: (e) => setLimit(Number(e.target.value)) })}
      </label>
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
            disabled={Boolean(busy) || tables.length === 0}
            onClick={() => act('save', () => saveAskSettings(tables, limit),
              state.enabled ? 'Saved. Shared tables change at once; deploy again to update the example questions.'
                : 'On. Deploy the site again (step 6) to show the question box.')}>
            {busy === 'save' ? 'Saving…' : state.enabled ? 'Save changes' : 'Turn on'}
          </button>
          {state.enabled && (
            <>
              <button type="button" className={button} disabled={Boolean(busy)}
                onClick={() => act('rotate', rotateAskKey, 'New key made. The old one stopped working: deploy the site again.')}>
                {busy === 'rotate' ? 'Working…' : 'Make a new key'}
              </button>
              <button type="button" className={`${button} text-red-700`} disabled={Boolean(busy)}
                onClick={() => act('off', turnOffAsk, 'Off. The box on the deployed site now says it is switched off.')}>
                {busy === 'off' ? 'Working…' : 'Turn off'}
              </button>
            </>
          )}
        </div>
      )}
      {notice && <p className="text-green-800">{notice}</p>}
      {error && <p className="text-red-700">{error}</p>}
    </div>
  )
}
