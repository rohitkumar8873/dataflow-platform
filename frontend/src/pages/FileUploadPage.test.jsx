import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import FileUploadPage from './FileUploadPage'
import * as uploads from '../services/uploadService'

vi.mock('../services/uploadService', () => ({
  getUploadConfig: vi.fn(),
  listUploads: vi.fn(),
  previewFile: vi.fn(),
  profileFile: vi.fn(),
  uploadFile: vi.fn(),
}))
vi.mock('../services/authToken', () => ({ getRole: () => 'admin' }))

const preview = (names) => ({
  columns: names.map((name) => ({ name, type: 'object' })),
  rows: [],
  preview_row_count: 0,
})
const csv = (name) => new File(['a\n1\n'], name, { type: 'text/csv' })

describe('FileUploadPage with several files', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    uploads.getUploadConfig.mockResolvedValue({ allowed_extensions: ['csv', 'json'], max_mb: 50 })
    uploads.listUploads.mockResolvedValue({ columns: [], rows: [] })
    uploads.profileFile.mockReturnValue(new Promise(() => {}))
    uploads.previewFile.mockImplementation((file) =>
      Promise.resolve(preview(file.name.startsWith('orders') ? ['order_id', 'amount'] : ['customer_id'])))
    uploads.uploadFile.mockImplementation((file, source) => Promise.resolve({ stored_path: `/raw/${source}/${file.name}` }))
  })

  async function choose(files) {
    const { container } = render(<FileUploadPage />)
    await screen.findByText(/max 50 MB per file/)
    const picker = container.querySelector('input[type="file"]')
    expect(picker).toHaveAttribute('multiple')
    fireEvent.change(picker, { target: { files } })
  }

  it('previews each file, suggests names and uploads them one after another', async () => {
    await choose([csv('orders_2026-12-16.csv'), csv('Customers.csv'), new File(['x'], 'notes.txt')])

    expect(await screen.findByLabelText('Source name for orders_2026-12-16.csv')).toHaveValue('orders')
    expect(screen.getByLabelText('Source name for Customers.csv')).toHaveValue('customers')
    expect(screen.getByText(/File type '.txt' is not allowed/)).toBeInTheDocument()
    await waitFor(() => expect(uploads.previewFile).toHaveBeenCalledTimes(2))

    const button = await screen.findByRole('button', { name: 'Upload 2 files (2 sources)' })
    fireEvent.click(button)
    await waitFor(() => expect(screen.getAllByText('Uploaded')).toHaveLength(2))
    expect(uploads.uploadFile.mock.calls.map(([file, source]) => [file.name, source])).toEqual([
      ['orders_2026-12-16.csv', 'orders'],
      ['Customers.csv', 'customers'],
    ])
    expect(screen.getByText('/raw/orders/orders_2026-12-16.csv')).toBeInTheDocument()
    expect(screen.getByText(/2 files uploaded/)).toBeInTheDocument()
  })

  it('blocks a bad source name and warns when one source gets different columns', async () => {
    await choose([csv('orders_2026-12-16.csv'), csv('customers.csv')])
    const second = await screen.findByLabelText('Source name for customers.csv')
    await screen.findByRole('button', { name: 'Upload 2 files (2 sources)' })

    fireEvent.change(second, { target: { value: 'orders' } })
    expect(await screen.findByText(/columns differ from orders_2026-12-16.csv/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Upload 2 files (1 source)' })).toBeEnabled()

    fireEvent.change(second, { target: { value: '9 bad' } })
    expect(screen.getByRole('button', { name: /Upload 2 files/ })).toBeDisabled()
    expect(screen.getByText('Fix the source names marked in red first.')).toBeInTheDocument()
  })

  it('keeps going when one upload fails, and can retry it', async () => {
    uploads.uploadFile.mockRejectedValueOnce(new Error('Warehouse asleep'))
    await choose([csv('orders.csv'), csv('customers.csv')])
    fireEvent.click(await screen.findByRole('button', { name: 'Upload 2 files (2 sources)' }))
    expect(await screen.findByText('Warehouse asleep')).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByText('Uploaded')).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: 'Upload file' }))
    await waitFor(() => expect(screen.getAllByText('Uploaded')).toHaveLength(2))
    expect(uploads.uploadFile).toHaveBeenCalledTimes(3)
  })
})
