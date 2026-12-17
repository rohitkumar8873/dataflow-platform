import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import BronzeDeletePanel from './BronzeDeletePanel'
import { deleteBronzeSource, getBronzeDeleteCheck } from '../../services/bronzeService'

vi.mock('../../services/bronzeService', () => ({ getBronzeDeleteCheck: vi.fn(), deleteBronzeSource: vi.fn() }))

describe('BronzeDeletePanel', () => {
  it('removes the chosen source from Bronze after its name is typed', async () => {
    getBronzeDeleteCheck.mockResolvedValue({ source_name: 'orders', bronze_table: 'c.bronze.orders', blockers: [] })
    deleteBronzeSource.mockResolvedValue({ source_name: 'orders', note: 'The uploaded files stay.' })
    const onDeleted = vi.fn()
    render(<BronzeDeletePanel sources={['customers', 'orders']} onDeleted={onDeleted} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Bronze source to remove' }), { target: { value: 'orders' } })
    fireEvent.click(screen.getByRole('button', { name: /Remove from Bronze/ }))
    expect(await screen.findByText(/c.bronze.orders/)).toBeInTheDocument()
    expect(getBronzeDeleteCheck).toHaveBeenCalledWith('orders')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'orders' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }))
    expect(await screen.findByText(/orders removed from Bronze/)).toBeInTheDocument()
    expect(deleteBronzeSource).toHaveBeenCalledWith('orders', 'orders')
    expect(onDeleted).toHaveBeenCalledWith({ source_name: 'orders', note: 'The uploaded files stay.' })
  })
})
