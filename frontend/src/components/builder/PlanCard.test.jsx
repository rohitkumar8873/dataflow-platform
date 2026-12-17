import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import PlanCard from './PlanCard'

const plan = {
  source_name: 'sales',
  gold_name: 'sales_revenue_by_city',
  silver: {
    primary_keys: ['order_id'],
    columns: [{ name: 'city', trim: true, case: 'upper' }],
    derived_columns: [{ name: 'amount', expression: 'price * qty' }],
    expectations: [{ name: 'valid_id', condition: 'order_id IS NOT NULL', action: 'drop' }],
  },
  gold: { group_by: ['city'], measures: [{ name: 'revenue', func: 'sum', column: 'amount' }] },
  charts: [{ title: 'Revenue by city', type: 'bar', table: 'sales_revenue_by_city', dimension: 'city', metric: 'revenue' }],
}

describe('PlanCard', () => {
  it('shows every part of the plan', () => {
    render(<PlanCard plan={plan} onChange={() => {}} />)
    expect(screen.getByText('city: trim, upper case')).toBeInTheDocument()
    expect(screen.getByText('new column amount = price * qty')).toBeInTheDocument()
    expect(screen.getByText('check valid_id: order_id IS NOT NULL (drop)')).toBeInTheDocument()
    expect(screen.getByText('revenue = sum(amount)')).toBeInTheDocument()
    expect(screen.getByLabelText('Gold table name')).toHaveValue('revenue_by_city')
    expect(screen.getByLabelText('Chart 1 title')).toHaveValue('Revenue by city')
  })

  it('removing a rule sends the edited plan', () => {
    const onChange = vi.fn()
    render(<PlanCard plan={plan} onChange={onChange} />)
    fireEvent.click(screen.getByLabelText('Remove rule for city'))
    expect(onChange.mock.calls[0][0].silver.columns).toEqual([])
  })

  it('a locked plan (during Build) has no remove buttons and no editing', () => {
    render(<PlanCard plan={plan} onChange={() => {}} locked />)
    expect(screen.queryByLabelText('Remove rule for city')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Gold table name')).toBeDisabled()
  })
})

const options = {
  silver: { cast_types: ['int', 'double'], case_options: ['upper', 'lower'], actions: ['warn', 'drop'], date_format_examples: [] },
  gold: { functions: ['sum', 'count'] },
  charts: { chart_types: ['bar', 'kpi'] },
}

describe('PlanCard editors', () => {
  it('"Add or change" on Gold lets the user add a measure, and Apply sends the new plan', () => {
    const onChange = vi.fn()
    const full = { ...plan, bronze_columns: ['order_id', 'city', 'price', 'qty', '_ingested_at'] }
    render(<PlanCard plan={full} onChange={onChange} options={options} />)
    fireEvent.click(screen.getAllByRole('button', { name: /Add or change/ })[1]) // 0 Silver, 1 Gold, 2 charts
    fireEvent.click(screen.getByRole('button', { name: /Add measure/ }))
    fireEvent.change(screen.getAllByPlaceholderText('result_name')[1], { target: { value: 'orders' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(onChange.mock.calls[0][0].gold.measures.map((m) => m.name)).toEqual(['revenue', 'orders'])
  })

  it('shows the error and keeps the editor open when Apply fails', () => {
    const onChange = vi.fn()
    render(<PlanCard plan={plan} onChange={onChange} options={options} />)
    fireEvent.click(screen.getAllByRole('button', { name: /Add or change/ })[2])
    fireEvent.change(screen.getByPlaceholderText('Chart title'), { target: { value: ' ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(screen.getByText('Chart 1 needs a title.')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('without options (or while locked) there is no "Add or change" button', () => {
    render(<PlanCard plan={plan} onChange={() => {}} />)
    expect(screen.queryByRole('button', { name: /Add or change/ })).not.toBeInTheDocument()
  })
})

describe('PlanCard with several sources', () => {
  const multi = {
    ...plan,
    source_name: 'orders',
    gold_name: 'orders_revenue_by_city',
    extra_sources: [{
      source_name: 'customers',
      bronze_columns: ['customer_id', 'city'],
      silver: { primary_keys: [], columns: [{ name: 'city', trim: true }], derived_columns: [], expectations: [] },
    }],
    gold: {
      ...plan.gold,
      base: 'orders',
      joins: [{ source: 'customers', left_key: 'customer_id', right_key: 'customer_id', how: 'left', left_table: 0 }],
    },
  }

  it('shows Silver rules per source and the join', () => {
    const onChange = vi.fn()
    render(<PlanCard plan={multi} onChange={onChange} />)
    expect(screen.getByText('Silver: orders')).toBeInTheDocument()
    expect(screen.getByText('Silver: customers')).toBeInTheDocument()
    expect(screen.getByText('left join customers on orders.customer_id = customers.customer_id')).toBeInTheDocument()
    fireEvent.click(screen.getAllByLabelText('Remove rule for city')[1]) // the customers one
    const next = onChange.mock.calls[0][0]
    expect(next.extra_sources[0].silver.columns).toEqual([])
    expect(next.silver.columns).toHaveLength(1)
  })
})
