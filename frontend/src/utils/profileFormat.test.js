import { describe, expect, it } from 'vitest'
import { columnsToShow, countSuggestions, describeRule, formatNumber } from './profileFormat'

describe('profileFormat', () => {
  it('describes a suggested rule in one line', () => {
    expect(describeRule({ trim: true, case: 'lower' })).toBe('trim · lower case')
    expect(describeRule({ cast: 'date', date_formats: ['yyyy-MM-dd', 'dd/MM/yyyy'] })).toBe(
      'cast to date (yyyy-MM-dd, dd/MM/yyyy)',
    )
    expect(describeRule({ fill_null: 'Unknown' })).toBe("fill empty with 'Unknown'")
    expect(describeRule({})).toBe('')
  })

  it('counts rules, checks and the key', () => {
    expect(countSuggestions({ silver_config: { primary_keys: ['id'], columns: [{}, {}], expectations: [{}] } })).toBe(4)
    expect(countSuggestions(null)).toBe(0)
  })

  it('formats numbers and filters columns with issues', () => {
    expect(formatNumber(1234567.8)).toBe((1234568).toLocaleString())
    expect(formatNumber(12.3456)).toBe('12.35')
    expect(formatNumber(null)).toBe('-')
    const cols = [{ issues: [], rule: {}, checks: [] }, { issues: ['x'], rule: {}, checks: [] }]
    expect(columnsToShow(cols, true)).toHaveLength(1)
    expect(columnsToShow(cols, false)).toHaveLength(2)
  })
})
