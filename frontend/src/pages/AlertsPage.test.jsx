import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import AlertsPage from './AlertsPage'
import { getAlerts } from '../services/alertsService'

vi.mock('../services/alertsService', () => ({
  ALERTS_EVENT: 'dataflow:alerts-changed',
  getAlerts: vi.fn(),
}))

const data = {
  alerts: [
    { id: 'run_failed:u1', level: 'critical', kind: 'run_failed', title: 'The latest pipeline run failed', detail: '2 error(s).', link: '/monitoring', at: 1797000000000 },
    { id: 'job_failed:9', level: 'critical', kind: 'job_failed', title: 'The last scheduled run did not succeed', detail: 'FAILED', link: 'https://x/run/9', at: 1797000000000 },
    { id: 'check_worse:o.q', level: 'warning', kind: 'check_worse', title: 'More rows fail check valid_qty on orders', detail: '20 up from 4', link: '/quality', at: 1797000000000 },
    { id: 'no_alert_emails', level: 'info', kind: 'no_alert_emails', title: 'No one is emailed when a scheduled run fails', detail: 'Add one.', link: '/monitoring', at: null },
  ],
  counts: { critical: 2, warning: 1, info: 1 },
  notes: [],
}

const renderPage = () => render(<MemoryRouter><AlertsPage /></MemoryRouter>)

describe('AlertsPage', () => {
  it('lists alerts with links and filters by level', async () => {
    getAlerts.mockResolvedValue(data)
    const seen = vi.fn()
    window.addEventListener('dataflow:alerts-changed', (e) => seen(e.detail))
    renderPage()
    expect(await screen.findByText('The latest pipeline run failed')).toBeInTheDocument()
    expect(seen).toHaveBeenCalledWith(data.counts) // the header bell gets the same counts
    expect(screen.getByText('Open in Databricks').closest('a')).toHaveAttribute('href', 'https://x/run/9')
    expect(screen.getByText('Open Data Quality').closest('a')).toHaveAttribute('href', '/quality')

    fireEvent.click(screen.getByRole('button', { name: 'Warning · 1' }))
    expect(screen.queryByText('The latest pipeline run failed')).not.toBeInTheDocument()
    expect(screen.getByText('More rows fail check valid_qty on orders')).toBeInTheDocument()
  })

  it('says all clear when nothing needs attention', async () => {
    getAlerts.mockResolvedValue({ alerts: [], counts: { critical: 0, warning: 0, info: 0 }, notes: ['The schedule could not be read: x'] })
    renderPage()
    expect(await screen.findByText(/All clear/)).toBeInTheDocument()
    expect(screen.getByText('The schedule could not be read: x')).toBeInTheDocument()
  })
})
