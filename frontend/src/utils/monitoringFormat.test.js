import { describe, expect, it } from 'vitest'
import { formatDuration, formatRows, formatTime } from './monitoringFormat'

describe('formatDuration', () => {
  it('shows seconds with one decimal under a minute', () => {
    expect(formatDuration(55.6)).toBe('55.6s')
  })
  it('shows minutes and seconds from one minute', () => {
    expect(formatDuration(125)).toBe('2m 5s')
  })
  it('shows a dash when there is no duration', () => {
    expect(formatDuration(null)).toBe('—')
    expect(formatDuration(undefined)).toBe('—')
  })
})

describe('formatRows', () => {
  it('uses Indian digit grouping', () => {
    expect(formatRows(110433)).toBe('1,10,433')
  })
  it('keeps zero as 0, not a dash', () => {
    expect(formatRows(0)).toBe('0')
  })
})

describe('formatTime', () => {
  it('shows a dash for a missing time', () => {
    expect(formatTime(null)).toBe('—')
  })
  it('includes the year for a real time', () => {
    expect(formatTime(Date.UTC(2026, 11, 12, 16, 25))).toContain('2026')
  })
})