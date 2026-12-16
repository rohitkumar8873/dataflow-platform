import { describe, expect, it } from 'vitest'
import { badEmails, splitEmails, normalizeTimezone, describeForm, formFromSchedule, formatRunTime, parseTime, requestFromForm, toggleDay } from './scheduleForm'

const form = { frequency: 'weekly', every_hours: 6, hour: 9, minute: 5, days: ['FRI', 'MON'], timezone: 'Asia/Kolkata' }

describe('scheduleForm', () => {
  it('describes the schedule the same way the backend does', () => {
    expect(describeForm(form)).toBe('Runs every Mon, Fri at 09:05 (Asia/Kolkata)')
    expect(describeForm({ ...form, frequency: 'daily' })).toBe('Runs every day at 09:05 (Asia/Kolkata)')
    expect(describeForm({ ...form, frequency: 'hourly', every_hours: 1 })).toBe('Runs every hour at :05 (Asia/Kolkata)')
    expect(describeForm({ ...form, days: [] })).toBe('Pick at least one day')
  })

  it('sends only what the frequency needs, days in week order', () => {
    expect(requestFromForm(form)).toEqual({ frequency: 'weekly', minute: 5, timezone: 'Asia/Kolkata', paused: false, alert_emails: [], hour: 9, days: ['MON', 'FRI'] })
    expect(requestFromForm({ ...form, frequency: 'hourly' }, true)).toEqual({ frequency: 'hourly', minute: 5, timezone: 'Asia/Kolkata', paused: true, alert_emails: [], every_hours: 6 })
  })

  it('reads a saved schedule, times and days', () => {
    expect(formFromSchedule({ schedule: { frequency: 'daily', hour: 7 } })).toMatchObject({ frequency: 'daily', hour: 7 })
    expect(formFromSchedule(null).frequency).toBe('daily')
    expect(parseTime('18:30')).toEqual({ hour: 18, minute: 30 })
    expect(parseTime('')).toBeNull()
    expect(toggleDay(['MON'], 'MON')).toEqual([])
    expect(toggleDay(['MON'], 'TUE')).toEqual(['MON', 'TUE'])
    expect(normalizeTimezone('Asia/Calcutta')).toBe('Asia/Kolkata')
    expect(formatRunTime('2026-12-17T06:00:00+05:30')).toBe('Thu 17 Dec, 06:00')
  })

  it('reads failure emails from text and back', () => {
    expect(splitEmails(' ops@x.com, dev@y.org;ops@x.com\n')).toEqual(['ops@x.com', 'dev@y.org'])
    expect(badEmails('ops@x.com, nope, a@b')).toEqual(['nope', 'a@b'])
    expect(formFromSchedule({ schedule: { frequency: 'daily' }, alert_emails: ['a@x.com', 'b@y.com'] }).emails).toBe('a@x.com, b@y.com')
    expect(requestFromForm({ ...formFromSchedule(null), emails: 'a@x.com' }).alert_emails).toEqual(['a@x.com'])
  })
})
