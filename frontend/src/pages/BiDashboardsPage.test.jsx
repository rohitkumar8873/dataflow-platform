import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import BiDashboardsPage from './BiDashboardsPage'
import * as bi from '../services/biService'
import { getRole } from '../services/authToken'

const initialize = vi.fn()
const viewers = []
vi.mock('@databricks/aibi-client', () => ({
  DatabricksDashboard: vi.fn(function DatabricksDashboard(options) {
    viewers.push(options)
    this.initialize = initialize
    this.destroy = vi.fn()
  }),
}))
vi.mock('../services/biService', () => ({
  getBiDashboards: vi.fn(),
  getAvailableDashboards: vi.fn(),
  addBiDashboard: vi.fn(),
  updateBiDashboard: vi.fn(),
  removeBiDashboard: vi.fn(),
  connectServicePrincipal: vi.fn(),
  disconnectServicePrincipal: vi.fn(),
  getEmbed: vi.fn(),
}))
vi.mock('../services/goldService', () => ({ listGoldTables: vi.fn().mockResolvedValue([{ gold_name: 'sales_by_region' }]) }))
vi.mock('../services/authToken', () => ({ getRole: vi.fn(() => 'admin') }))

const ID = '01ef0123456789abcdef0123456789ab'
const dash = { id: ID, title: 'Sales overview', description: 'Revenue by region', page_id: '', gold_tables: ['sales_by_region'],
  on_site: true, link: `https://h/dashboardsv3/${ID}/published` }
const base = { connected: false, client_id: '', instance_url: 'https://h', dashboards: [], max_dashboards: 20 }

beforeEach(() => {
  vi.clearAllMocks()
  viewers.length = 0
  getRole.mockReturnValue('admin')
  bi.getAvailableDashboards.mockResolvedValue([{ id: ID, title: 'Sales overview' }])
})

describe('BiDashboardsPage', () => {
  it('connects a service principal and adds a dashboard from the picker', async () => {
    bi.getBiDashboards.mockResolvedValue(base)
    bi.connectServicePrincipal.mockResolvedValue({ ...base, connected: true, client_id: 'abc-123' })
    bi.addBiDashboard.mockResolvedValue({ ...base, connected: true, client_id: 'abc-123', dashboards: [dash] })
    bi.getEmbed.mockResolvedValue({ instance_url: 'https://h', workspace_id: '74', dashboard_id: ID, page_id: '', token: 'tok' })
    render(<BiDashboardsPage />)

    fireEvent.change(await screen.findByLabelText('Client ID'), { target: { value: 'abc-123' } })
    fireEvent.change(screen.getByLabelText('OAuth secret'), { target: { value: 's3cret-value' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText(/Connected:/)).toBeInTheDocument()
    expect(bi.connectServicePrincipal).toHaveBeenCalledWith('abc-123', 's3cret-value')

    fireEvent.change(await screen.findByLabelText('Pick a dashboard'), { target: { value: ID } })
    fireEvent.click(await screen.findByLabelText(/sales_by_region/))
    fireEvent.click(screen.getByRole('button', { name: /Add dashboard/ }))
    await waitFor(() => expect(bi.addBiDashboard).toHaveBeenCalledWith(
      { ref: ID, title: '', description: '', gold_tables: ['sales_by_region'], on_site: true }))

    expect(await screen.findByRole('heading', { name: 'Sales overview' })).toBeInTheDocument()
    await waitFor(() => expect(initialize).toHaveBeenCalled())
    expect(viewers[0]).toMatchObject({ dashboardId: ID, workspaceId: '74', token: 'tok', instanceUrl: 'https://h' })
    expect(screen.getByText('Open in Databricks').closest('a')).toHaveAttribute('href', dash.link)
  })

  it('asks for the service principal before showing a dashboard, and guests cannot edit', async () => {
    getRole.mockReturnValue('guest')
    bi.getBiDashboards.mockResolvedValue({ ...base, dashboards: [dash] })
    render(<BiDashboardsPage />)
    expect(await screen.findByText(/Connect the service principal above/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Client ID')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Add dashboard/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument()
    expect(bi.getEmbed).not.toHaveBeenCalled()
  })

  it('warns about a link that is not a dashboard', async () => {
    bi.getBiDashboards.mockResolvedValue(base)
    render(<BiDashboardsPage />)
    fireEvent.change(await screen.findByLabelText('Dashboard link or ID'), { target: { value: 'https://example.com/x' } })
    expect(screen.getByText(/doesn't look like a dashboard link/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Add dashboard/ })).toBeDisabled()
  })
})
