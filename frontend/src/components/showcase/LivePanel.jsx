import { createElement as h, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getLiveSettings, rotateLiveKey, saveLiveSettings, turnOffLive } from '../../services/showcaseService'

const button = 'rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50'
const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')

// Live dashboards on the website: the deployed page reads the picked dashboards from the API, and the charts change
// by themselves after every pipeline run (scheduled or by hand). Deploy once; new data needs no deploy.
export default function LivePanel({ readOnly }) {
  const [state, setState] = useState(null)
  const [picked, setPicked] = useState([])
  const [minutes, setMinutes] = useState(15)
  const [busy, setBusy] = useState('loading')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const apply = (data) => {
    setState(data)
    setPicked(data.dashboards)
    setMinutes(data.refresh_minutes)
  }

  useEffect(() => {
    let active = true
    getLiveSettings()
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
  const max = state.limits.max_dashboards
  const toggle = (name) => setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : [...p, name]))

  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-600">
        Shows your dashboards on the website as live charts. The site reads the newest Gold data from this app, so
        after every pipeline run (for example an hourly weather API on a <Link to="/monitoring" className="text-indigo-700 underline">schedule</Link>)
        the charts change by themselves. Deploy the site once; new data needs no deploy. Visitors only get the chart
        numbers: never SQL, table names, credentials or other data.
      </p>
      <p className="rounded-lg bg-sky-50 px-3 py-2 text-sky-900">
        The app checks at most once a minute whether a new pipeline run has finished, without starting the SQL
        warehouse, and runs the chart queries again only after a new run. So the warehouse starts once per run, not
        once per visitor.
      </p>
      <p>
        Status: <b>{state.enabled ? 'On' : 'Off'}</b>
        {state.latest_run?.started_at
          ? <> · newest finished run started {when(state.latest_run.started_at)}</>
          : <> · no finished pipeline run yet</>}
      </p>
      <fieldset className="space-y-1" disabled={readOnly}>
        <legend className="font-medium">Dashboards to show live (up to {max})</legend>
        {state.available.length === 0 && <p className="text-slate-500">No dashboard is saved yet. Make one in Dashboard Builder first.</p>}
        {state.available.map((name) => (
          <label key={name} className="flex items-center gap-2">
            {h('input', { type: 'checkbox', checked: picked.includes(name), onChange: () => toggle(name),
              disabled: readOnly || (!picked.includes(name) && picked.length >= max) })}
            <code>{name}</code>
          </label>
        ))}
      </fieldset>
      <label className="block max-w-xs space-y-1">
        <span className="font-medium">An open page checks for new data every</span>
        {h('select', { value: minutes, disabled: readOnly, className: 'w-full rounded border border-slate-300 px-3 py-2',
          onChange: (e) => setMinutes(Number(e.target.value)) },
        state.limits.refresh_minutes.map((m) => h('option', { key: m, value: m }, `${m} minutes`)))}
      </label>
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
            disabled={Boolean(busy) || picked.length === 0}
            onClick={() => act('save', () => saveLiveSettings(picked, minutes),
              state.enabled ? 'Saved. The site shows the new picks on its next check; deploy again only to change how often it checks.'
                : 'On. Deploy the site again (step 7) to show the live charts. After that, new data needs no deploy.')}>
            {busy === 'save' ? 'Saving…' : state.enabled ? 'Save changes' : 'Turn on'}
          </button>
          {state.enabled && (
            <>
              <button type="button" className={button} disabled={Boolean(busy)}
                onClick={() => act('rotate', rotateLiveKey, 'New key made. The old one stopped working: deploy the site again.')}>
                {busy === 'rotate' ? 'Working…' : 'Make a new key'}
              </button>
              <button type="button" className={`${button} text-red-700`} disabled={Boolean(busy)}
                onClick={() => act('off', turnOffLive, 'Off. The deployed site now says live data is switched off.')}>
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
