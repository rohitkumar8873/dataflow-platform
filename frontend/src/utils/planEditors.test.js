import { describe, expect, it } from 'vitest'
import {
  applyCharts,
  applyGold,
  applySilver,
  bronzeColumnsFor,
  describeJoins,
  goldColumns,
  newChartRow,
  removeSilverItem,
  silverOutputColumns,
} from './planEdits'

const plan = {
  source_name: 'sales',
  gold_name: 'sales_by_city',
  bronze_columns: ['order_id', 'city', 'unit_price', 'qty', '_source_file', '_file_modified_at', '_ingested_at'],
  silver: {
    primary_keys: [], row_filter: null, custom_sql: null, expectations: [],
    columns: [{ name: 'unit_price', cast: 'double', rename_to: 'price' }],
    derived_columns: [{ name: 'amount', expression: 'price * qty' }],
  },
  gold: { base: 'sales', group_by: ['city'], measures: [{ name: 'revenue', func: 'sum', column: 'amount' }] },
  charts: [{ title: 'Revenue by city', type: 'bar', table: 'sales_by_city', dimension: 'city', metric: 'revenue' }],
}

describe('plan editors', () => {
  it('knows the Silver columns after renames and derived columns (no audit columns)', () => {
    expect(silverOutputColumns(plan)).toEqual(['order_id', 'city', 'price', 'qty', 'amount'])
  })

  it('gives the rule table cleaned names with the file types', () => {
    const preview = { columns: [{ name: 'Order ID', type: 'int64' }, { name: 'City', type: 'object' }] }
    expect(bronzeColumnsFor(plan, preview).slice(0, 2)).toEqual([
      { name: 'order_id', type: 'int64' }, { name: 'city', type: 'object' }])
  })

  it('Silver changes that remove a Gold column are refused, other Gold parts are trimmed', () => {
    const noDerived = { ...plan.silver, derived_columns: [] }
    expect(() => applySilver(plan, noDerived)).toThrow('Change the Gold measures first')
    const dropCity = { ...plan.silver, columns: [...plan.silver.columns, { name: 'city', drop: true }] }
    const next = applySilver(plan, dropCity)
    expect(next.gold.group_by).toEqual([])
    expect(next.charts[0]).toMatchObject({ type: 'kpi', dimension: null })
  })

  it('Gold edits are checked and charts follow them', () => {
    expect(() => applyGold(plan, { groupBy: ['city'], measures: [] })).toThrow('at least one measure')
    expect(() => applyGold(plan, { groupBy: ['city'], measures: [{ name: 'city', func: 'count', column: 'order_id' }] }))
      .toThrow('same name as a group-by')
    const next = applyGold(plan, { groupBy: ['city'], measures: [{ name: ' orders ', func: 'count', column: 'order_id' }] })
    expect(next.gold.measures[0].name).toBe('orders')
    expect(next.charts).toHaveLength(1)
    expect(next.charts[0]).toMatchObject({ type: 'kpi', metric: 'orders' }) // old chart's measure is gone
  })

  it('charts the user adds get the Gold table, and need a title', () => {
    const rows = [{ ...newChartRow(plan), title: 'Revenue' }, { ...newChartRow(plan), title: 'Total', type: 'kpi' }]
    const next = applyCharts(plan, rows)
    expect(next.charts[0]).toMatchObject({ table: 'sales_by_city', dimension: 'city', metric: 'revenue', type: 'bar' })
    expect(next.charts[1].dimension).toBeNull()
    expect(() => applyCharts(plan, [{ ...newChartRow(plan) }])).toThrow('Chart 1 needs a title')
  })
})

describe('plans for several sources', () => {
  const silver = (columns = []) => ({ primary_keys: [], columns, derived_columns: [], expectations: [], row_filter: null })
  const plan = {
    source_name: 'orders',
    bronze_columns: ['order_id', 'customer_id', 'amount', '_ingested_at'],
    silver: silver(),
    extra_sources: [{ source_name: 'customers', bronze_columns: ['customer_id', 'city'], silver: silver() }],
    gold_name: 'orders_revenue_by_city',
    gold: {
      base: 'orders',
      joins: [{ source: 'customers', left_key: 'customer_id', right_key: 'customer_id', how: 'left', left_table: 0 }],
      group_by: ['city'],
      measures: [{ name: 'revenue', func: 'sum', column: 'amount' }],
    },
    charts: [{ title: 'Revenue', type: 'bar', table: 'orders_revenue_by_city', dimension: 'city', metric: 'revenue' }],
  }

  it('Gold can use the columns of the base and the joined sources', () => {
    expect(goldColumns(plan)).toEqual(['order_id', 'customer_id', 'amount', 'city'])
    expect(goldColumns({ ...plan, gold: { ...plan.gold, joins: [] } })).toEqual(['order_id', 'customer_id', 'amount'])
    expect(describeJoins(plan)).toEqual(['left join customers on orders.customer_id = customers.customer_id'])
  })

  it('edits the right source', () => {
    const renamed = applySilver(plan, silver([{ name: 'city', rename_to: 'town' }]), 1)
    expect(renamed.extra_sources[0].silver.columns[0].rename_to).toBe('town')
    expect(renamed.silver).toBe(plan.silver)
    expect(renamed.gold.group_by).toEqual([]) // city is gone, so its chart became a KPI
    expect(renamed.charts[0].type).toBe('kpi')
    expect(removeSilverItem(renamed, 'columns', 0, 1).extra_sources[0].silver.columns).toEqual([])
  })

  it('refuses Silver rules that drop a join key', () => {
    expect(() => applySilver(plan, silver([{ name: 'customer_id', drop: true }]), 1)).toThrow('joins on customer_id')
    expect(() => applySilver(plan, silver([{ name: 'customer_id', rename_to: 'cid' }]), 0)).toThrow('joins on customer_id')
  })
})
