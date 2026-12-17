import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import BuilderPage from './BuilderPage'

describe('BuilderPage', () => {
  it('asks for a file first, then suggests a source name from it', () => {
    const { container } = render(<MemoryRouter><BuilderPage /></MemoryRouter>)
    const button = screen.getByRole('button', { name: /Make a plan/ })
    expect(button).toBeDisabled()

    const picker = container.querySelector('input[type="file"]')
    fireEvent.change(picker, { target: { files: [new File(['a,b\n1,2\n'], 'Sales Report 2024.xlsx')] } })
    expect(screen.getByLabelText('Source name for Sales Report 2024.xlsx')).toHaveValue('sales_report_2024')
    expect(button).toBeEnabled()
  })

  it('takes several files, one source name each, and groups files that share a name', () => {
    const { container } = render(<MemoryRouter><BuilderPage /></MemoryRouter>)
    const picker = container.querySelector('input[type="file"]')
    expect(picker).toHaveAttribute('multiple')
    const files = ['orders.csv', 'customers.csv', 'orders_2026-12-16.csv'].map((name) => new File(['a\n1\n'], name))
    fireEvent.change(picker, { target: { files } })

    expect(screen.getByLabelText('Source name for orders_2026-12-16.csv')).toHaveValue('orders')
    expect(screen.getByText(/3 files as 2 sources/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Source name for customers.csv'), { target: { value: '1 bad' } })
    expect(screen.getByRole('button', { name: /Make a plan/ })).toBeDisabled()
    fireEvent.click(screen.getByLabelText('Remove customers.csv'))
    expect(screen.getByText(/2 files as 1 source/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Make a plan/ })).toBeEnabled()
  })
})
