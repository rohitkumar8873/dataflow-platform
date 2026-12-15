import { describe, expect, it } from 'vitest'
import { describeRule, goldNameFor, planProblem, removeChart, removeGroupBy, removeMeasure, renameGold, updateChart } from './planEdits'

const plan = {
  source_name: 'sales',
  gold_name: 'sales_revenue_by_city',
  silver: { primary_keys: [], columns: [], derived_columns: [], expectations: [] },
  gold: {
    group_by: ['city'],
    measures: [{ name: 'revenue', func: 'sum', column: 'amount' }, { name: 'orders', func: 'count', column: 'order_id' }],
  },
  charts: [
    { title: 'Revenue by city', type: 'bar', table: 'sales_revenue_by_city', dimension: 'city', metric: 'revenue' },
    { title: 'Orders', type: 'kpi', table: 'sales_revenue_by_city', dimension: null, metric: 'orders' },
  ],
}

describe('plan edits', () => {
  it('Gold names always keep the source prefix and update the charts', () => {
    expect(goldNameFor('sales', 'Revenue by City!')).toBe('sales_revenue_by_city')
    expect(goldNameFor('sales', '')).toBe('sales_summary')
    const renamed = renameGold(plan, 'top cities')
    expect(renamed.gold_name).toBe('sales_top_cities')
    expect(renamed.charts.every((c) => c.table === 'sales_top_cities')).toBe(true)
  })

  it('removing a group-by column turns its charts into KPIs', () => {
    const next = removeGroupBy(plan, 'city')
    expect(next.gold.group_by).toEqual([])
    expect(next.charts[0]).toMatchObject({ type: 'kpi', dimension: null })
  })

  it('removing a measure removes its charts but always keeps one measure and one chart', () => {
    const next = removeMeasure(plan, 'revenue')
    expect(next.gold.measures.map((m) => m.name)).toEqual(['orders'])
    expect(next.charts.map((c) => c.title)).toEqual(['Orders'])
    expect(removeMeasure(next, 'orders')).toBe(next)
    expect(removeChart(next, 0)).toBe(next)
  })

  it('a chart that stops being a KPI gets the first group-by column', () => {
    expect(updateChart(plan, 1, { type: 'bar' }).charts[1]).toMatchObject({ type: 'bar', dimension: 'city' })
    expect(updateChart(plan, 0, { type: 'kpi' }).charts[0].dimension).toBeNull()
  })

  it('describes rules and blocks empty chart titles', () => {
    expect(describeRule({ name: 'unit_price', cast: 'double', rename_to: 'price' })).toBe('unit_price: cast to double, rename to price')
    expect(planProblem(plan)).toBeNull()
    expect(planProblem(updateChart(plan, 0, { title: ' ' }))).toBe('Every chart needs a title.')
  })
})
