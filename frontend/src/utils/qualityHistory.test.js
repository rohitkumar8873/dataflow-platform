import { describe, expect, it } from 'vitest'
import { changeAt, filterChecks, runRows, sparkPoints, tablesOf } from './qualityHistory'

const p = (failed, passed = 10) => ({ failed, passed, failed_pct: (100 * failed) / (failed + passed) })
const checks = [
  { table: 'orders', check: 'valid_qty', series: [p(4), p(2), p(6)] },
  { table: 'orders', check: 'valid_id', series: [p(0), null, p(0)] },
  { table: 'stock', check: 'valid_sku', series: [null, null, p(1)] },
]

describe('qualityHistory', () => {
  it('builds one chart row per run with a pass rate', () => {
    const rows = runRows([{ started_at: 0, failed_records: 1, passed_records: 3, warned_records: 1, dropped_records: 0 }])
    expect(rows[0]).toMatchObject({ index: 0, failed: 1, warned: 1, passRate: 75 })
    expect(runRows([{ started_at: 0, failed_records: 0, passed_records: 0, warned_records: 0, dropped_records: 0 }])[0].passRate).toBeNull()
  })

  it('works out the change at any run, skipping runs where a check did not run', () => {
    expect(changeAt(checks[0], 2)).toEqual({ trend: 'up', change: 4 })
    expect(changeAt(checks[0], 1)).toEqual({ trend: 'down', change: -2 })
    expect(changeAt(checks[1], 2)).toEqual({ trend: 'same', change: 0 })
    expect(changeAt(checks[2], 2).trend).toBe('new')
    expect(changeAt(checks[2], 1).trend).toBe('absent')
  })

  it('filters by table, text and failing at the chosen run', () => {
    expect(filterChecks(checks, { table: 'stock', runIndex: 2 })).toHaveLength(1)
    expect(filterChecks(checks, { query: 'QTY', runIndex: 2 })).toHaveLength(1)
    expect(filterChecks(checks, { onlyFailing: true, runIndex: 2 }).map((c) => c.check)).toEqual(['valid_qty', 'valid_sku'])
    expect(filterChecks(checks, { onlyFailing: true, runIndex: 0 }).map((c) => c.check)).toEqual(['valid_qty'])
    expect(tablesOf(checks)).toEqual(['orders', 'stock'])
  })

  it('draws a sparkline with the worst run at the top and gaps skipped', () => {
    const pts = sparkPoints(checks[1].series, 100, 20)
    expect(pts.map((x) => x.i)).toEqual([0, 2])
    const qty = sparkPoints(checks[0].series, 100, 20)
    expect(Math.min(...qty.map((x) => x.y))).toBe(qty[2].y) // 6 failed is the highest point
  })
})
