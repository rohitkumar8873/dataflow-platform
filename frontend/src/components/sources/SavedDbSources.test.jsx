import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SavedDbSources from './SavedDbSources'
import {
  listSavedDbSources, pullDbSource, removeDbSource, resetDbWatermark, updateDbSource,
} from '../../services/dbSourceService'

vi.mock('../../services/dbSourceService', () => ({
  listSavedDbSources: vi.fn(),
  pullDbSource: vi.fn(),
  removeDbSource: vi.fn(),
  resetDbWatermark: vi.fn(),
  updateDbSource: vi.fn(),
}))

const orders = {
  source_name: 'shop_orders', engine: 'postgresql', host: 'db.example.com', database_name: 'shop', schema_name: 'sales',
  table_name: 'orders', incremental_column: 'updated_at', watermark: '2026-12-16T04:10:00', refresh_hours: 1,
  on_schedule: true, last_pulled_at: '2026-12-17T05:05:00', last_rows: 12, last_status: 'ok', last_error: null,
}
const customers = {
  source_name: 'crm_customers', engine: 'mysql', host: 'mysql.example.com', database_name: 'crm', schema_name: '',
  table_name: 'customers', incremental_column: '', watermark: null, refresh_hours: 24, on_schedule: false,
  last_pulled_at: '2026-12-17T01:00:00', last_rows: 0, last_status: 'error', last_error: 'Could not connect: timeout',
}

describe('SavedDbSources', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listSavedDbSources.mockResolvedValue([orders, customers])
  })

  it('lists sources with their table, watermark, last pull and errors', async () => {
    render(<SavedDbSources />)
    expect(await screen.findByText('shop_orders')).toBeInTheDocument()
    expect(screen.getByText(/\(1 of 2\)/)).toBeInTheDocument()
    expect(screen.getByText(/PostgreSQL · db.example.com\/shop/)).toBeInTheDocument()
    expect(screen.getByText(/last value 2026-12-16T04:10:00/)).toBeInTheDocument()
    expect(screen.getByText(/last pull 2026-12-17 05:05, 12 rows/)).toBeInTheDocument()
    expect(screen.getByText(/A full copy every pull/)).toBeInTheDocument()
    expect(screen.getByText('Could not connect: timeout')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Reset watermark' })).toHaveLength(1)
  })

  it('changes the schedule and pulls now', async () => {
    updateDbSource.mockResolvedValue({})
    pullDbSource.mockResolvedValue({ rows: 0, skipped: 'no new rows', watermark: '2026-12-16T04:10:00' })
    render(<SavedDbSources />)
    fireEvent.click(await screen.findByLabelText('Pull crm_customers on schedule'))
    await waitFor(() => expect(updateDbSource).toHaveBeenCalledWith('crm_customers', { on_schedule: true }))
    fireEvent.change(screen.getByLabelText('Refresh shop_orders'), { target: { value: '6' } })
    await waitFor(() => expect(updateDbSource).toHaveBeenCalledWith('shop_orders', { refresh_hours: 6 }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Pull now' })[0])
    expect(await screen.findByText(/No new rows since the last pull/)).toBeInTheDocument()
    expect(pullDbSource).toHaveBeenCalledWith('shop_orders', true)
  })

  it('resets a watermark and asks before removing', async () => {
    resetDbWatermark.mockResolvedValue({})
    removeDbSource.mockResolvedValue({ removed: true })
    render(<SavedDbSources />)
    fireEvent.click(await screen.findByRole('button', { name: 'Reset watermark' }))
    await waitFor(() => expect(resetDbWatermark).toHaveBeenCalledWith('shop_orders'))
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[1])
    expect(screen.getByText(/deletes its saved login/)).toBeInTheDocument()
    expect(removeDbSource).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }))
    await waitFor(() => expect(removeDbSource).toHaveBeenCalledWith('crm_customers'))
  })

  it('hides the controls for guests and explains an empty list', async () => {
    render(<SavedDbSources canEdit={false} />)
    await screen.findByText('shop_orders')
    expect(screen.queryByRole('button', { name: 'Pull now' })).not.toBeInTheDocument()
    listSavedDbSources.mockResolvedValue([])
    render(<SavedDbSources />)
    expect(await screen.findByText(/None yet/)).toBeInTheDocument()
  })
})
