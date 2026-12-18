import { beforeEach, describe, expect, it } from 'vitest'
import { addHistory, chartRows, fullName, loadHistory, loadTabs, quoteName, sortRows, toCsv } from './sqlEditor'

describe('sqlEditor utils', () => {
  beforeEach(() => localStorage.clear())

  it('quotes only names that need it', () => {
    expect(quoteName('orders')).toBe('orders')
    expect(quoteName('order items')).toBe('`order items`')
    expect(quoteName('we`ird')).toBe('`we``ird`')
    expect(fullName('my-cat', 'gold', 'sales')).toBe('`my-cat`.gold.sales')
  })

  it('makes CSV with quotes, nulls and objects', () => {
    const csv = toCsv([{ name: 'id' }, { name: 'note' }, { name: 'tags' }], [[1, 'a, "b"', [1, 2]], [2, null, null]])
    expect(csv).toBe('id,note,tags\r\n1,"a, ""b""","[1,2]"\r\n2,,')
  })

  it('sums values per label for charts and sorts with nulls last', () => {
    const rows = [['Delhi', 10], ['Pune', 5], ['Delhi', '2.5'], [null, 1]]
    expect(chartRows(rows, 0, 1)).toEqual([{ label: 'Delhi', value: 12.5 }, { label: 'Pune', value: 5 }, { label: 'null', value: 1 }])
    expect(sortRows([[3], [null], [10], [1]], 0, 'asc').map((r) => r[0])).toEqual([1, 3, 10, null])
    expect(sortRows([['b2'], ['b10'], ['a']], 0, 'desc').map((r) => r[0])).toEqual(['b10', 'b2', 'a'])
  })

  it('remembers tabs and keeps the last 20 different runs', () => {
    const tabs = loadTabs()
    expect(tabs.list).toHaveLength(1)
    for (let i = 0; i < 25; i += 1) addHistory({ sql: `SELECT ${i}`, at: 'x', ok: true })
    addHistory({ sql: 'SELECT 24', at: 'y', ok: true })
    const history = loadHistory()
    expect(history).toHaveLength(20)
    expect(history[0]).toMatchObject({ sql: 'SELECT 24', at: 'y' })
  })
})
