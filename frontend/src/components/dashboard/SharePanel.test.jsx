import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import SharePanel from './SharePanel'
import { createShare, listShares, revokeShare } from '../../services/dashboardService'

vi.mock('../../services/dashboardService', () => ({
  listShares: vi.fn(),
  createShare: vi.fn(),
  revokeShare: vi.fn(() => Promise.resolve({})),
  shareUrl: (s) => `https://app.test/share/${s.catalog}/${s.token}`,
}))

describe('SharePanel', () => {
  it('makes a link for the chosen days, shows it once, and revokes after a confirm', async () => {
    listShares.mockResolvedValueOnce([]).mockResolvedValue([
      { share_id: 'abc123def456', created_at: '2026-12-16T10:00:00', expires_at: '2026-12-17T10:00:00' },
    ])
    createShare.mockResolvedValue({ share_id: 'abc123def456', token: 'tok_123', catalog: 'demo1' })
    render(<SharePanel name="sales" onClose={() => {}} />)
    expect(await screen.findByText('None. This dashboard is private.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Link works for'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }))
    await waitFor(() => expect(createShare).toHaveBeenCalledWith('sales', 1))
    expect(await screen.findByDisplayValue('https://app.test/share/demo1/tok_123')).toBeInTheDocument()
    expect(await screen.findByText('…def456')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }))
    expect(revokeShare).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, revoke' }))
    await waitFor(() => expect(revokeShare).toHaveBeenCalledWith('sales', 'abc123def456'))
  })
})
