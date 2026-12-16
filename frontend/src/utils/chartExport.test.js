import { describe, expect, it } from 'vitest'
import { chartCsv, csvCell, slug } from './chartExport'
import { parseSharePath } from './shareLink'

describe('chart export', () => {
  it('writes CSV with the real column names', () => {
    const chart = { title: 'Sales by City', type: 'bar', dimension: 'city', metric: 'amount', agg: 'sum' }
    expect(chartCsv(chart, [{ label: 'Delhi', value: 5 }, { label: 'Pune, MH', value: 2.5 }]))
      .toBe('city,sum_amount\r\nDelhi,5\r\n"Pune, MH",2.5\r\n')
    expect(chartCsv({ ...chart, type: 'kpi', dimension: null }, [{ value: 7 }])).toBe('sum_amount\r\n7\r\n')
  })

  it('never lets a cell run as a spreadsheet formula, but keeps negative numbers', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"')
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(csvCell('-12.5')).toBe('-12.5')
    expect(csvCell(null)).toBe('')
  })

  it('makes safe file names', () => {
    expect(slug('Sales by City (2026)!')).toBe('sales_by_city_2026')
    expect(slug('')).toBe('chart')
  })

  it('reads share links', () => {
    expect(parseSharePath('/share/demo1/abcDEF_123-x')).toEqual({ catalog: 'demo1', token: 'abcDEF_123-x' })
    expect(parseSharePath('/share/demo1')).toBeNull()
    expect(parseSharePath('/share/bad-catalog/x')).toBeNull()
  })
})
