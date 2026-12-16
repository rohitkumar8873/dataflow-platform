import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import SharedDashboardPage from './SharedDashboardPage'
import { getSharedDashboard } from '../services/dashboardService'

vi.mock('../services/dashboardService', () => ({ getSharedDashboard: vi.fn(), getChartData: vi.fn() }))

describe('SharedDashboardPage', () => {
  it('shows the shared charts read-only, from one answer', async () => {
    getSharedDashboard.mockResolvedValue({
      dashboard_name: 'sales', expires_at: '2026-12-23T10:00:00', loaded_at: '2026-12-16T10:00:00+00:00',
      charts: [
        { title: 'Total sales', type: 'kpi', table: 'sales_by_city', metric: 'amount', agg: 'sum', rows: [{ value: 1234 }] },
        { title: 'Broken', type: 'bar', table: 'x', dimension: 'a', metric: 'b', agg: 'sum', rows: null, error: 'This chart could not be loaded.' },
      ],
    })
    render(<SharedDashboardPage pathname="/share/demo1/abcdefghijklmnopqrstuvwxyz" />)
    expect(await screen.findByText('Total sales')).toBeInTheDocument()
    expect(getSharedDashboard).toHaveBeenCalledWith('demo1', 'abcdefghijklmnopqrstuvwxyz')
    expect(screen.getByText('1,234')).toBeInTheDocument()
    expect(screen.getByText('This chart could not be loaded.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /CSV/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
  })

  it('explains a link that does not work', async () => {
    getSharedDashboard.mockRejectedValue(new Error('This link does not exist, has expired or was revoked.'))
    render(<SharedDashboardPage pathname="/share/demo1/abcdefghijklmnopqrstuvwxyz" />)
    expect(await screen.findByText(/has expired or was revoked/)).toBeInTheDocument()
  })
})
