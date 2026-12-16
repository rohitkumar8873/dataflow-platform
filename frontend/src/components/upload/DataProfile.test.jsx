import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import DataProfile from './DataProfile'

const profile = {
  rows: 5,
  truncated: false,
  column_count: 2,
  duplicate_rows: 1,
  completeness_pct: 90,
  key_column: 'order_id',
  silver_config: { primary_keys: ['order_id'], columns: [{ name: 'city', trim: true, case: 'lower' }], expectations: [] },
  reasons: ['city: 2 value(s) with extra spaces'],
  columns: [
    { name: 'Order ID', bronze_name: 'order_id', kind: 'text', nulls: 0, null_pct: 0, distinct: 5, issues: [], rule: {}, checks: [],
      top_values: [{ value: 'A1', count: 1 }] },
    { name: 'City', bronze_name: 'city', kind: 'text', nulls: 1, null_pct: 20, distinct: 2,
      issues: ['2 value(s) with extra spaces'], rule: { trim: true, case: 'lower' }, checks: [],
      top_values: [{ value: 'Pune', count: 3 }] },
    { name: 'Qty', bronze_name: 'qty', kind: 'number', nulls: 0, null_pct: 0, distinct: 3, issues: [], rule: {}, checks: [],
      min: 1, max: 5, mean: 3, histogram: [{ from: 1, to: 3, count: 2 }, { from: 3, to: 5, count: 3 }] },
  ],
}

describe('DataProfile', () => {
  it('shows the summary, the suggestions and one card per column', () => {
    render(<DataProfile profile={profile} footer="Open Silver" />)
    expect(screen.getByText('key: order_id')).toBeInTheDocument()
    expect(screen.getByText('2 suggested Silver rule(s)')).toBeInTheDocument()
    expect(screen.getByText('Suggested: trim · lower case')).toBeInTheDocument()
    expect(screen.getByText('→ order_id')).toBeInTheDocument()
  })

  it('reads a histogram bar on hover and can hide clean columns', () => {
    render(<DataProfile profile={profile} />)
    fireEvent.mouseEnter(screen.getByRole('img', { name: '3 – 5: 3 rows' }))
    expect(screen.getByText('3 – 5: 3 rows')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Only columns with issues'))
    expect(screen.queryByText('Order ID')).not.toBeInTheDocument()
    expect(screen.getByText('City')).toBeInTheDocument()
  })
})
