import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UploadDeletePanel from './UploadDeletePanel'
import { deleteUpload, getUploadDeleteCheck } from '../../services/uploadService'

vi.mock('../../services/uploadService', () => ({ getUploadDeleteCheck: vi.fn(), deleteUpload: vi.fn() }))

const UPLOADS = [
  { upload_id: 'u1', original_filename: 'Orders_Jan.csv', source_name: 'orders', uploaded_at: '2026-12-01T10:00:00Z' },
  { upload_id: 'u2', original_filename: 'orders_feb.csv', source_name: 'orders', uploaded_at: '2026-12-02T10:00:00Z' },
]

describe('UploadDeletePanel', () => {
  beforeEach(() => vi.clearAllMocks())

  it('deletes the chosen file after its name is typed', async () => {
    getUploadDeleteCheck.mockResolvedValue({ stored_path: '/Volumes/c/l/orders/a.csv', bronze_table: 'c.bronze.orders',
      source_name: 'orders', other_files: 1, blockers: [] })
    deleteUpload.mockResolvedValue({ original_filename: 'Orders_Jan.csv', note: 'Rows stay until Full refresh.' })
    const onDeleted = vi.fn()
    render(<UploadDeletePanel uploads={UPLOADS} onDeleted={onDeleted} />)
    expect(screen.queryByRole('button', { name: /Delete this file/ })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'File to delete' }), { target: { value: 'u1' } })
    fireEvent.click(screen.getByRole('button', { name: /Delete this file/ }))
    expect(await screen.findByText(/stay until the pipeline runs with Full refresh/)).toBeInTheDocument()
    expect(getUploadDeleteCheck).toHaveBeenCalledWith('u1')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'orders_jan.csv' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }))
    expect(await screen.findByText(/Orders_Jan.csv deleted/)).toBeInTheDocument()
    expect(deleteUpload).toHaveBeenCalledWith('u1', 'orders_jan.csv')
    expect(onDeleted).toHaveBeenCalled()
  })

  it('shows why the last file of a source cannot go', async () => {
    getUploadDeleteCheck.mockResolvedValue({ stored_path: 'x', bronze_table: null, source_name: 'orders', other_files: 0,
      blockers: ["It is the only file of 'orders'. Delete the whole source on the Data Sources page instead."] })
    render(<UploadDeletePanel uploads={UPLOADS} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'File to delete' }), { target: { value: 'u2' } })
    fireEvent.click(screen.getByRole('button', { name: /Delete this file/ }))
    expect(await screen.findByText(/Data Sources page instead/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete for good' })).not.toBeInTheDocument()
  })
})
