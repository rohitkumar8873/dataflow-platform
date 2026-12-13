import { describe, expect, it } from 'vitest'
import { emptyChart, toSpec } from './chartSpec'

const draft = { ...emptyChart([{ name: 'sales_by_city' }]), title: '  Revenue  ', dimension: 'city', metric: 'revenue' }

describe('emptyChart', () => {
  it('starts on the first Gold table', () => {
    expect(emptyChart([{ name: 'sales_by_city' }]).table).toBe('sales_by_city')
  })
  it('copes with no Gold tables yet', () => {
    expect(emptyChart([]).table).toBe('')
  })
})

describe('toSpec', () => {
  it('trims the title', () => {
    expect(toSpec(draft).title).toBe('Revenue')
  })
  it('sends null, not an empty string, for "no dimension"', () => {
    expect(toSpec({ ...draft, dimension: '' }).dimension).toBeNull()
  })
  it('drops the dimension for a KPI', () => {
    expect(toSpec({ ...draft, type: 'kpi' }).dimension).toBeNull()
  })
  it('turns the limit into a number, with 20 as the fallback', () => {
    expect(toSpec({ ...draft, limit: '5' }).limit).toBe(5)
    expect(toSpec({ ...draft, limit: '' }).limit).toBe(20)
  })
})