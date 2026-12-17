import { useEffect, useState } from 'react'
import { CalendarClock, ExternalLink, Mail } from 'lucide-react'
import { deleteSchedule, getSchedule, pauseSchedule, saveSchedule } from '../../services/scheduleService'
import { formatTime } from '../../utils/monitoringFormat'
import {
  DAYS, DAY_LABEL, EVERY_HOURS, badEmails, describeForm, formFromSchedule, formatRunTime, parseTime, requestFromForm,
  timeValue, timezoneChoices, toggleDay,
} from '../../utils/scheduleForm'

const FREQUENCIES = [
  { value: 'hourly', label: 'Every few hours' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
]
const input = 'rounded-lg border border-slate-300 px-2 py-1.5 text-sm'
const RUN_STYLE = { SUCCESS: 'text-emerald-700', FAILED: 'text-red-700', CANCELED: 'text-slate-500' }

function StatusPill({ data }) {
  if (!data?.scheduled) return <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">Off</span>
  return data.paused ? (
    <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200">Paused</span>
  ) : (
    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">Active</span>
  )
}

// Schedule the pipeline: pick a pattern, see it in plain words, save, pause or remove
export default function ScheduleCard() {
  const [state, setState] = useState({ loading: true, data: null, error: '' })
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState('') // '' | 'save' | 'pause' | 'delete'
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    getSchedule()
      .then((data) => {
        if (!active) return
        setState({ loading: false, data, error: '' })
        setForm(formFromSchedule(data))
      })
      .catch((e) => {
        if (!active) return
        setState({ loading: false, data: null, error: e.message })
        setForm(formFromSchedule(null))
      })
    return () => {
      active = false
    }
  }, [])

  const act = async (kind, call, message) => {
    setBusy(kind)
    setNotice('')
    setState((s) => ({ ...s, error: '' }))
    try {
      const data = await call()
      setState({ loading: false, data, error: '' })
      if (data.schedule) setForm(formFromSchedule(data))
      setNotice(message)
    } catch (e) {
      setState((s) => ({ ...s, error: e.message }))
    } finally {
      setBusy('')
      setConfirmDelete(false)
    }
  }

  const data = state.data
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const wrongEmails = form ? badEmails(form.emails) : []
  const invalid = (form?.frequency === 'weekly' && form.days.length === 0) || wrongEmails.length > 0

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4" aria-label="Pipeline schedule">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-medium text-slate-900">
          <CalendarClock className="h-4 w-4 text-indigo-600" /> Schedule
          <StatusPill data={data} />
        </h2>
        {data?.scheduled && <p className="text-sm text-slate-600">{data.description}</p>}
        {data?.scheduled && data.api_sources?.length > 0 && (
          <p className="text-sm text-slate-600">
            Each run first refreshes {data.api_sources.length} saved API source(s): {data.api_sources.join(', ')}. Manage them on Data Sources.
          </p>
        )}
      </div>

      {state.loading && <p className="mt-2 text-sm text-slate-400">Reading the schedule…</p>}
      {state.error && <p className="mt-2 whitespace-pre-wrap rounded bg-red-50 p-2 text-sm text-red-700">{state.error}</p>}
      {notice && <p className="mt-2 rounded bg-green-50 p-2 text-sm text-green-700">{notice}</p>}

      {form && (
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="How often">
              {FREQUENCIES.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  role="radio"
                  aria-checked={form.frequency === f.value}
                  onClick={() => set({ frequency: f.value })}
                  className={`rounded-lg border px-3 py-1.5 text-sm ${form.frequency === f.value ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              {form.frequency === 'hourly' ? (
                <>
                  <label htmlFor="sched-every">Every</label>
                  <select id="sched-every" className={input} value={form.every_hours} onChange={(e) => set({ every_hours: Number(e.target.value) })}>
                    {EVERY_HOURS.map((n) => <option key={n} value={n}>{n === 1 ? '1 hour' : `${n} hours`}</option>)}
                  </select>
                  <label htmlFor="sched-minute">at minute</label>
                  <select id="sched-minute" className={input} value={form.minute} onChange={(e) => set({ minute: Number(e.target.value) })}>
                    {[0, 15, 30, 45].map((m) => <option key={m} value={m}>:{String(m).padStart(2, '0')}</option>)}
                  </select>
                </>
              ) : (
                <>
                  <label htmlFor="sched-time">At</label>
                  <input
                    id="sched-time"
                    type="time"
                    className={input}
                    value={timeValue(form)}
                    onChange={(e) => {
                      const t = parseTime(e.target.value)
                      if (t) set(t)
                    }}
                  />
                </>
              )}
              <label htmlFor="sched-tz">time zone</label>
              <select id="sched-tz" className={input} value={form.timezone} onChange={(e) => set({ timezone: e.target.value })}>
                {timezoneChoices(form.timezone).map((tz) => <option key={tz} value={tz}>{tz}</option>)}
              </select>
            </div>

            {form.frequency === 'weekly' && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Days">
                {DAYS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={form.days.includes(d)}
                    onClick={() => set({ days: toggleDay(form.days, d) })}
                    className={`w-12 rounded-lg border py-1 text-sm ${form.days.includes(d) ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-300 text-slate-600'}`}
                  >
                    {DAY_LABEL[d]}
                  </button>
                ))}
              </div>
            )}

            <p className={`text-sm ${form.frequency === 'weekly' && form.days.length === 0 ? 'text-red-600' : 'text-slate-700'}`}>{describeForm(form)}</p>

            <div className="space-y-1">
              <label htmlFor="sched-emails" className="flex items-center gap-1.5 text-sm text-slate-700">
                <Mail className="h-3.5 w-3.5 text-slate-500" /> Email when a scheduled run fails
              </label>
              <input
                id="sched-emails"
                type="text"
                inputMode="email"
                placeholder="you@example.com, teammate@example.com"
                className={`${input} w-full max-w-md ${wrongEmails.length ? 'border-red-400' : ''}`}
                value={form.emails}
                onChange={(e) => set({ emails: e.target.value })}
              />
              <p className={`text-xs ${wrongEmails.length ? 'text-red-600' : 'text-slate-500'}`}>
                {wrongEmails.length
                  ? `Not an email address: ${wrongEmails.join(', ')}`
                  : 'Up to 5 addresses. Databricks sends the email; runs started with Run pipeline show on the Alerts page instead.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(busy) || invalid}
                onClick={() => act('save', () => saveSchedule(requestFromForm(form, data?.paused ?? false)), 'Schedule saved. The pipeline was deployed with the latest code.')}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {busy === 'save' ? 'Saving… (deploys the pipeline)' : data?.scheduled ? 'Update schedule' : 'Save schedule'}
              </button>
              {data?.scheduled && (
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => act('pause', () => pauseSchedule(!data.paused), data.paused ? 'Schedule resumed.' : 'Schedule paused. No runs start until you resume it.')}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {busy === 'pause' ? '…' : data.paused ? 'Resume' : 'Pause'}
                </button>
              )}
              {data?.job_id && !confirmDelete && (
                <button type="button" disabled={Boolean(busy)} onClick={() => setConfirmDelete(true)} className="px-2 py-2 text-sm text-red-700 hover:underline disabled:opacity-50">
                  Remove schedule
                </button>
              )}
              {confirmDelete && (
                <span className="flex items-center gap-2 rounded-lg bg-red-50 px-2 py-1 text-sm text-red-800">
                  Remove the schedule job? The pipeline and tables stay.
                  <button type="button" onClick={() => act('delete', deleteSchedule, 'Schedule removed. Runs now start only from Run pipeline.')} className="font-medium underline">
                    {busy === 'delete' ? 'Removing…' : 'Yes, remove'}
                  </button>
                  <button type="button" onClick={() => setConfirmDelete(false)} className="underline">Cancel</button>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Each scheduled run uses serverless compute. On Databricks Free Edition it counts toward the daily usage
              limit (runs may wait or stop when it is used up); on a paid workspace it is billed like any pipeline
              run. Pick the least frequent schedule you need.
            </p>
          </div>

          <div className="space-y-3 text-sm">
            <div>
              <p className="font-medium text-slate-700">Next runs</p>
              {data?.next_runs?.length ? (
                <ul className="mt-1 space-y-0.5 tabular-nums text-slate-700">
                  {data.next_runs.map((t) => <li key={t}>{formatRunTime(t)} <span className="text-slate-400">({data.timezone})</span></li>)}
                </ul>
              ) : (
                <p className="mt-1 text-slate-500">{data?.scheduled ? (data.paused ? 'None while paused.' : 'Not known for a custom schedule.') : 'Not scheduled.'}</p>
              )}
            </div>
            <div>
              <p className="font-medium text-slate-700">Latest scheduled runs</p>
              {data?.recent_runs?.length ? (
                <ul className="mt-1 space-y-0.5">
                  {data.recent_runs.map((r) => (
                    <li key={r.run_id} className="flex items-center gap-2">
                      <span className="tabular-nums text-slate-600">{formatTime(r.started_at)}</span>
                      <span className={`font-medium ${RUN_STYLE[r.state] ?? 'text-blue-700'}`}>{r.state ?? 'RUNNING'}</span>
                      {r.url && (
                        <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-indigo-700 hover:underline">
                          Databricks <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-slate-500">None yet.</p>
              )}
            </div>
            {data?.job_name && <p className="text-xs text-slate-500">Databricks job: <span className="font-mono">{data.job_name}</span></p>}
          </div>
        </div>
      )}
    </section>
  )
}
