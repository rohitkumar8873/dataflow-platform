import { describe, expect, it } from 'vitest'
import { configFromForm, emptyForm, emptyJoin, formFromConfig, removeJoin } from './goldRules'

describe('goldRules joins and catalogs', () => {
  it('sends no catalog and no joins for a single table in this project', () => {
    const config = configFromForm({ ...emptyForm(), base: 'orders' })
    expect(config.base_catalog).toBeNull()
    expect(config.joins).toEqual([])
    expect(config.join).toBeNull()
  })

  it('keeps several joins, their catalogs and key tables through save and reopen', () => {
    const form = {
      ...emptyForm(),
      base: 'orders',
      baseCatalog: 'sales_prod',
      joins: [
        { ...emptyJoin(), source: 'customers', catalog: 'crm', left_key: 'cid', right_key: 'id' },
        { ...emptyJoin(), source: 'regions', catalog: '', left_table: '1', left_key: 'city', right_key: 'city' },
      ],
    }
    const config = configFromForm(form)
    expect(config.base_catalog).toBe('sales_prod')
    expect(config.joins.map((j) => [j.catalog, j.left_table])).toEqual([['crm', 0], [null, 1]])

    const back = formFromConfig('x', config)
    expect(back.baseCatalog).toBe('sales_prod')
    expect(back.joins.map((j) => [j.source, j.catalog, j.left_table])).toEqual([['customers', 'crm', 0], ['regions', '', 1]])
  })

  it('opens an older config with one join', () => {
    const back = formFromConfig('x', { base: 'orders', join: { source: 'c', left_key: 'a', right_key: 'b', how: 'inner' } })
    expect(back.baseCatalog).toBe('')
    expect(back.joins).toEqual([{ source: 'c', catalog: '', left_table: 0, left_key: 'a', right_key: 'b', how: 'inner', ignore_case: false }])
  })

  it('re-points later joins when one is removed', () => {
    const joins = [
      { ...emptyJoin(), source: 'a' },
      { ...emptyJoin(), source: 'b', left_table: 1, left_key: 'k' },
      { ...emptyJoin(), source: 'c', left_table: 2, left_key: 'k2' },
    ]
    const out = removeJoin(joins, 0)
    expect(out.map((j) => [j.source, j.left_table, j.left_key])).toEqual([['b', 0, ''], ['c', 1, 'k2']])
  })
})
