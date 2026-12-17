import { describe, expect, it } from 'vitest'
import { fileExtension, groupBySource, suggestSourceName } from './sourceNames'

describe('suggestSourceName', () => {
  it('cleans the file name', () => {
    expect(suggestSourceName('Sales Report 2024.csv')).toBe('sales_report_2024')
    expect(suggestSourceName('2024 sales.xlsx')).toBe('src_2024_sales')
  })

  it('leaves out a batch date at the end', () => {
    expect(suggestSourceName('orders_2026-12-16.csv')).toBe('orders')
    expect(suggestSourceName('order_items 20261216.csv')).toBe('order_items')
    expect(suggestSourceName('2026-12-16.csv')).toBe('src_2026_12_16')
  })
})

describe('groupBySource', () => {
  it('groups files that share a name, case and spaces ignored', () => {
    const items = [{ id: 1, sourceName: 'orders' }, { id: 2, sourceName: 'customers' }, { id: 3, sourceName: 'Orders ' }]
    expect(groupBySource(items).map((g) => [g.sourceName, g.items.map((i) => i.id)])).toEqual([
      ['orders', [1, 3]],
      ['customers', [2]],
    ])
  })

  it('reads the extension', () => {
    expect(fileExtension('a.b.CSV')).toBe('csv')
    expect(fileExtension('noext')).toBe('')
  })
})
