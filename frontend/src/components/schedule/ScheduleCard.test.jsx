import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ScheduleCard from './ScheduleCard'
import * as api from '../../services/scheduleService'

vi.mock('../../services/scheduleService', () => ({
  getSchedule: vi.fn(),
  saveSchedule: vi.fn(),
  pauseSchedule: vi.fn(),
  deleteSchedule: vi.fn(),
}))

const saved = {
  job_name: 'dataflow_medallion_rohit_demo schedule',
  job_id: 5,
  scheduled: true,
  paused: false,
  timezone: 'Asia/Kolkata',
  schedule: { frequency: 'daily', every_hours: 1, hour: 6, minute: 0, days: ['MON'], timezone: 'Asia/Kolkata', paused: false },
  description: 'Runs every day at 06:00 (Asia/Kolkata)',
  next_runs: ['2026-12-17T06:00:00+05:30'],
  recent_runs: [{ run_id: 1, started_at: 1765900000000, state: 'SUCCESS', url: 'https://example.test/run/1' }],
}

describe('ScheduleCard', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows an existing schedule with its next and latest runs', async () => {
    api.getSchedule.mockResolvedValue(saved)
    render(<ScheduleCard />)
    expect(await screen.findByText('Active')).toBeInTheDocument()
    expect(screen.getByText('Thu 17 Dec, 06:00')).toBeInTheDocument()
    expect(screen.getByText('SUCCESS')).toBeInTheDocument()
  })

  it('says which saved API sources each scheduled run refreshes first', async () => {
    api.getSchedule.mockResolvedValue({ ...saved, api_sources: ['usgs_quakes', 'crypto_markets'] })
    render(<ScheduleCard />)
    expect(await screen.findByText(/first refreshes 2 saved API source\(s\): usgs_quakes, crypto_markets/)).toBeInTheDocument()
  })

  it('builds a weekly schedule, previews it and saves only the needed fields', async () => {
    api.getSchedule.mockResolvedValue({ job_name: 'x schedule', scheduled: false })
    api.saveSchedule.mockResolvedValue(saved)
    render(<ScheduleCard />)
    expect(await screen.findByText('Off')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Weekly' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fri' }))
    fireEvent.change(screen.getByLabelText('At'), { target: { value: '09:30' } })
    expect(screen.getByText(/Runs every Mon, Fri at 09:30/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }))
    await waitFor(() => expect(api.saveSchedule).toHaveBeenCalled())
    expect(api.saveSchedule.mock.calls[0][0]).toMatchObject({ frequency: 'weekly', hour: 9, minute: 30, days: ['MON', 'FRI'] })
    expect(await screen.findByText(/Schedule saved/)).toBeInTheDocument()
  })

  it('asks before removing, and pauses', async () => {
    api.getSchedule.mockResolvedValue(saved)
    api.pauseSchedule.mockResolvedValue({ ...saved, paused: true, next_runs: [] })
    api.deleteSchedule.mockResolvedValue({ job_name: 'x', scheduled: false, deleted: true })
    render(<ScheduleCard />)
    fireEvent.click(await screen.findByRole('button', { name: 'Pause' }))
    expect(await screen.findByText('Paused')).toBeInTheDocument()
    expect(api.pauseSchedule).toHaveBeenCalledWith(true)

    fireEvent.click(screen.getByRole('button', { name: 'Remove schedule' }))
    expect(api.deleteSchedule).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }))
    expect(await screen.findByText('Off')).toBeInTheDocument()
  })

  it('refuses a weekly schedule with no days', async () => {
    api.getSchedule.mockResolvedValue({ job_name: 'x', scheduled: false })
    render(<ScheduleCard />)
    fireEvent.click(await screen.findByRole('radio', { name: 'Weekly' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mon' }))
    expect(screen.getByText('Pick at least one day')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save schedule' })).toBeDisabled()
  })
})
