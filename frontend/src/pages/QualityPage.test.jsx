import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import QualityPage from './QualityPage'

const p = (failed, passed) => ({ failed, passed, failed_pct: Math.round((10000 * failed) / (failed + passed)) / 100 })

vi.mock('../services/monitoringService', () => ({
  getQualityHistory: vi.fn(() =>
    Promise.resolve({
      runs: [
        { update_id: 'r1', started_at: 1765800000000, state: 'COMPLETED', failed_records: 4, passed_records: 196, warned_records: 4, dropped_records: 0 },
        { update_id: 'r2', started_at: 1765900000000, state: 'COMPLETED', failed_records: 6, passed_records: 194, warned_records: 6, dropped_records: 0 },
      ],
      checks: [
        { table: 'orders', check: 'valid_qty', action: 'warn', series: [p(4, 96), p(6, 94)], runs_seen: 2, failing_runs: 2, pass_rate: 95 },
        { table: 'orders', check: 'valid_id', action: 'drop', series: [p(0, 100), p(0, 100)], runs_seen: 2, failing_runs: 0, pass_rate: 100 },
      ],
      summary: {},
    }),
  ),
}))

const renderPage = () => render(<MemoryRouter><QualityPage /></MemoryRouter>)

describe('QualityPage', () => {
  it('shows the latest run, then an earlier run when it is picked', async () => {
    renderPage()
    expect(await screen.findByText('valid_qty')).toBeInTheDocument()
    expect(screen.getByText('97%')).toBeInTheDocument() // pass rate of the latest run (194 / 200)
    expect(screen.getByText('▲ 2 more')).toBeInTheDocument()

    const runs = screen.getAllByRole('button', { pressed: false }).filter((b) => b.closest('[aria-label="Pick a run"]'))
    fireEvent.click(runs[0])
    expect(screen.getByText('98%')).toBeInTheDocument()
    expect(screen.getAllByText('first run').length).toBe(2)
  })

  it('filters to failing checks and opens a check', async () => {
    renderPage()
    await screen.findByText('valid_id')
    fireEvent.click(screen.getByLabelText('Only failing'))
    expect(screen.queryByText('valid_id')).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('valid_qty'))
    const detail = screen.getByRole('region', { name: 'Check detail' })
    expect(within(detail).getByText(/Failed in 2 of 2 runs/)).toBeInTheDocument()
    expect(within(detail).getByRole('button', { name: /Suggest a fix with AI/ })).toBeInTheDocument()
  })

  it('offers no AI fix for a check that never failed', async () => {
    renderPage()
    fireEvent.click(await screen.findByText('valid_id'))
    const detail = screen.getByRole('region', { name: 'Check detail' })
    expect(within(detail).queryByRole('button', { name: /Suggest a fix with AI/ })).not.toBeInTheDocument()
  })
})
