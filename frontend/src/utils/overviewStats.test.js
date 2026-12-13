import { describe, expect, it } from 'vitest'
import { countOf, latestRunState } from './overviewStats'

describe('countOf', () => {
  it('counts a plain list', () => expect(countOf([1, 2, 3])).toBe(3))
  it('counts the list inside an object', () => expect(countOf({ runs: [{}, {}], total: 9 })).toBe(2))
  it('gives null when there is no list', () => {
    expect(countOf({ total: 9 })).toBeNull()
    expect(countOf(null)).toBeNull()
  })
})

describe('latestRunState', () => {
  it('reads the newest run', () => expect(latestRunState({ runs: [{ state: 'COMPLETED' }, { state: 'FAILED' }] })).toBe('COMPLETED'))
  it('gives null when there are no runs', () => expect(latestRunState({ runs: [] })).toBeNull())
})
