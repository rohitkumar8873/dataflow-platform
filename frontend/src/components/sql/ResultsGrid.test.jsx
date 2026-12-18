import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ResultsGrid from './ResultsGrid'

const result = {
  columns: [{ name: 'city', type: 'string' }, { name: 'revenue', type: 'decimal(38,2)' }],
  rows: [['Pune', 50], ['Delhi', 120.5], ['Agra', null]],
  row_count: 3, truncated: true, max_rows: 1000, elapsed_ms: 1530,
}

describe('ResultsGrid', () => {
  it('shows rows, the run time and when rows were cut', () => {
    render(<ResultsGrid result={result} />)
    expect(screen.getByText(/3 rows · 1.5s · showing the first 1,000 rows/)).toBeInTheDocument()
    expect(screen.getByText('Delhi')).toBeInTheDocument()
    expect(screen.getByText('null')).toBeInTheDocument()
  })

  it('sorts by a column and switches to a chart', () => {
    render(<ResultsGrid result={result} />)
    fireEvent.click(screen.getByRole('button', { name: 'revenue' }))
    const cells = screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[1].textContent)
    expect(cells).toEqual(['Pune', 'Delhi', 'Agra'])
    fireEvent.click(screen.getByRole('button', { name: /revenue/ }))
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Delhi')
    fireEvent.click(screen.getByRole('button', { name: /Chart/ }))
    expect(screen.getByLabelText('Label column')).toHaveValue('0')
    expect(screen.getByLabelText('Value column')).toHaveValue('1')
  })

  it('needs a number column for a chart', () => {
    render(<ResultsGrid result={{ ...result, columns: [{ name: 'a', type: 'string' }, { name: 'b', type: 'string' }] }} />)
    fireEvent.click(screen.getByRole('button', { name: /Chart/ }))
    expect(screen.getByText(/needs at least one number column/)).toBeInTheDocument()
  })
})
