// Form state for the pipeline schedule, and the plain-words preview shown while editing.

export const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']
export const DAY_LABEL = { MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun' }
export const EVERY_HOURS = [1, 2, 3, 4, 6, 8, 12]

// Some browsers still report old names (e.g. Asia/Calcutta); use the current ones
const ALIASES = { 'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Europe/Kiev': 'Europe/Kyiv' }
export const normalizeTimezone = (tz) => ALIASES[tz] ?? tz
export const browserTimezone = () => normalizeTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')

export function timezoneChoices(current) {
  return [...new Set([current, browserTimezone(), 'UTC', 'Asia/Kolkata', 'Europe/London', 'America/New_York'].filter(Boolean))]
}

export const defaultForm = () => ({
  frequency: 'daily',
  every_hours: 6,
  hour: 6,
  minute: 0,
  days: ['MON'],
  timezone: browserTimezone(),
  emails: '',
})

// Saved schedule from the API -> form (falls back to the default for a custom cron made in Databricks)
export const formFromSchedule = (saved) =>
  saved?.schedule
    ? { ...defaultForm(), ...saved.schedule, emails: (saved.alert_emails ?? saved.schedule.alert_emails ?? []).join(', ') }
    : defaultForm()

// "a@x.com, b@y.com; c@z.com" -> ["a@x.com", "b@y.com", "c@z.com"] (the backend checks each address)
export const splitEmails = (text) => [...new Set((text || '').split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean))]
const EMAIL = /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/
export const badEmails = (text) => splitEmails(text).filter((e) => !EMAIL.test(e))

const pad = (n) => String(n).padStart(2, '0')
export const timeValue = (form) => `${pad(form.hour)}:${pad(form.minute)}`

export function parseTime(value) {
  const [h, m] = (value || '').split(':').map(Number)
  return Number.isInteger(h) && Number.isInteger(m) ? { hour: h, minute: m } : null
}

// Same wording as the backend, so the preview matches what is saved
export function describeForm(form) {
  if (form.frequency === 'hourly') {
    const every = form.every_hours === 1 ? 'every hour' : `every ${form.every_hours} hours`
    return `Runs ${every} at :${pad(form.minute)} (${form.timezone})`
  }
  if (form.frequency === 'daily') return `Runs every day at ${timeValue(form)} (${form.timezone})`
  const days = DAYS.filter((d) => form.days.includes(d)).map((d) => DAY_LABEL[d])
  return days.length ? `Runs every ${days.join(', ')} at ${timeValue(form)} (${form.timezone})` : 'Pick at least one day'
}

// What to send: only the fields that matter for the chosen frequency
export function requestFromForm(form, paused = false) {
  const base = { frequency: form.frequency, minute: form.minute, timezone: form.timezone, paused, alert_emails: splitEmails(form.emails) }
  if (form.frequency === 'hourly') return { ...base, every_hours: form.every_hours }
  if (form.frequency === 'daily') return { ...base, hour: form.hour }
  return { ...base, hour: form.hour, days: DAYS.filter((d) => form.days.includes(d)) }
}

export const toggleDay = (days, day) => (days.includes(day) ? days.filter((d) => d !== day) : [...days, day])

// "2026-12-17T06:00:00+05:30" -> "Thu 17 Dec, 06:00" (the wall-clock time in the schedule's own time zone)
export function formatRunTime(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || '')
  if (!m) return iso || ''
  const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  const day = date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  return `${day.replace(',', '')}, ${m[4]}:${m[5]}`
}
