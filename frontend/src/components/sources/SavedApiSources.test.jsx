import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SavedApiSources from './SavedApiSources'
import {
  getNotebookRun, listSavedApiSources, removeSavedApiSource, resetApiWatermark, runSavedApiSource, setApiOnSchedule,
} from '../../services/apiSourceService'

vi.mock('../../services/apiSourceService', () => ({
  listSavedApiSources: vi.fn(),
  setApiOnSchedule: vi.fn(),
  runSavedApiSource: vi.fn(),
  resetApiWatermark: vi.fn(),
  removeSavedApiSource: vi.fn(),
  getNotebookRun: vi.fn(),
}))

const quakes = {
  source_name: 'usgs_quakes', url: 'https://earthquake.usgs.gov/fdsnws/event/1/query', records_path: 'features',
  layout: 'rows', keep: [], incremental_column: 'properties_time', last_watermark: '1765843200000', last_rows: 12,
  last_fetched_at: '2026-12-16T06:30:00', on_schedule: true,
}
const users = {
  source_name: 'dummy_users', url: 'https://dummyjson.com/users', records_path: '', layout: 'auto', keep: [],
  incremental_column: '', last_watermark: null, last_rows: null, last_fetched_at: null, on_schedule: false,
}

describe('SavedApiSources', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listSavedApiSources.mockResolvedValue([quakes, users])
  })

  it('lists saved sources with their plan, watermark and last run', async () => {
    render(<SavedApiSources />)
    expect(await screen.findByText('usgs_quakes')).toBeInTheDocument()
    expect(screen.getByText(/\(1 of 2\)/)).toBeInTheDocument()
    expect(screen.getByText(/last seen 1765843200000/)).toBeInTheDocument()
    expect(screen.getByText(/last run 2026-12-16 06:30, 12 rows/)).toBeInTheDocument()
    expect(screen.getByText(/the AI finds the records each run/)).toBeInTheDocument()
    expect(screen.getByText(/not run yet/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Reset watermark' })).toHaveLength(1) // only for incremental sources
  })

  it('turns the schedule on and resets a watermark', async () => {
    setApiOnSchedule.mockResolvedValue({})
    resetApiWatermark.mockResolvedValue({})
    render(<SavedApiSources />)
    fireEvent.click(await screen.findByLabelText('Refresh dummy_users on schedule'))
    await waitFor(() => expect(setApiOnSchedule).toHaveBeenCalledWith('dummy_users', true))
    fireEvent.click(screen.getByRole('button', { name: 'Reset watermark' }))
    await waitFor(() => expect(resetApiWatermark).toHaveBeenCalledWith('usgs_quakes'))
    await waitFor(() => expect(listSavedApiSources.mock.calls.length).toBeGreaterThanOrEqual(3))
  })

  it('runs a saved source now and follows the notebook run', async () => {
    const onRefreshed = vi.fn()
    runSavedApiSource.mockResolvedValue({ run_id: 7, state: 'RUNNING', done: false, ok: false })
    getNotebookRun.mockResolvedValue({
      run_id: 7, state: 'TERMINATED', done: true, ok: true,
      output: { rows: 0, skipped: 'no new rows', watermark: '1765843200000', pipeline_update_id: null },
    })
    render(<SavedApiSources pollMs={20} onRefreshed={onRefreshed} />)
    fireEvent.click((await screen.findAllByRole('button', { name: 'Run now' }))[0])
    expect(await screen.findByText(/No new rows since the last run/)).toBeInTheDocument()
    expect(runSavedApiSource).toHaveBeenCalledWith('usgs_quakes', true)
    expect(onRefreshed).toHaveBeenCalled()
  })

  it('asks before removing and keeps the data', async () => {
    removeSavedApiSource.mockResolvedValue({ removed: true })
    render(<SavedApiSources />)
    fireEvent.click((await screen.findAllByRole('button', { name: 'Remove' }))[1])
    expect(screen.getByText(/Its landed files and tables stay/)).toBeInTheDocument()
    expect(removeSavedApiSource).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }))
    await waitFor(() => expect(removeSavedApiSource).toHaveBeenCalledWith('dummy_users'))
  })

  it('hides the controls for guests', async () => {
    render(<SavedApiSources canEdit={false} />)
    await screen.findByText('usgs_quakes')
    expect(screen.queryByRole('button', { name: 'Run now' })).not.toBeInTheDocument()
  })

  it('explains what to do when nothing is saved yet', async () => {
    listSavedApiSources.mockResolvedValue([])
    render(<SavedApiSources />)
    expect(await screen.findByText(/None yet/)).toBeInTheDocument()
  })
})
