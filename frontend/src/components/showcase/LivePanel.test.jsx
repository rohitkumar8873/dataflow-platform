import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LivePanel from './LivePanel'
import { getLiveSettings, rotateLiveKey, saveLiveSettings, turnOffLive } from '../../services/showcaseService'

vi.mock('../../services/showcaseService', () => ({
  getLiveSettings: vi.fn(), saveLiveSettings: vi.fn(), rotateLiveKey: vi.fn(), turnOffLive: vi.fn(),
}))

const LIMITS = { max_dashboards: 2, refresh_minutes: [5, 15, 30, 60] }
const OFF = { enabled: false, dashboards: [], refresh_minutes: 15, available: ['sales', 'weather', 'stock'], latest_run: null, limits: LIMITS }
const show = (props) => render(<MemoryRouter><LivePanel {...props} /></MemoryRouter>)

describe('LivePanel', () => {
  beforeEach(() => vi.clearAllMocks())

  it('turns live charts on with the ticked dashboards and the check interval', async () => {
    getLiveSettings.mockResolvedValue(OFF)
    saveLiveSettings.mockResolvedValue({ ...OFF, enabled: true, dashboards: ['weather'], refresh_minutes: 5,
      latest_run: { run_id: 'r1', started_at: '2026-12-17T05:00:00+00:00' } })
    show({ readOnly: false })
    const on = await screen.findByRole('button', { name: 'Turn on' })
    expect(on).toBeDisabled() // nothing ticked yet
    expect(screen.getByText(/no finished pipeline run yet/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'weather' }))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '5' } })
    fireEvent.click(on)
    expect(await screen.findByText(/new data needs no deploy\.$/)).toBeInTheDocument()
    expect(saveLiveSettings).toHaveBeenCalledWith(['weather'], 5)
    expect(screen.getByText(/newest finished run started/)).toBeInTheDocument()
  })

  it('stops ticking at the limit', async () => {
    getLiveSettings.mockResolvedValue({ ...OFF, dashboards: ['sales', 'weather'] })
    show({ readOnly: false })
    expect(await screen.findByRole('checkbox', { name: 'stock' })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'sales' })).not.toBeDisabled()
  })

  it('makes a new key and turns it off', async () => {
    const on = { ...OFF, enabled: true, dashboards: ['sales'] }
    getLiveSettings.mockResolvedValue(on)
    rotateLiveKey.mockResolvedValue(on)
    turnOffLive.mockResolvedValue(OFF)
    show({ readOnly: false })
    fireEvent.click(await screen.findByRole('button', { name: 'Make a new key' }))
    expect(await screen.findByText(/The old one stopped working/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }))
    expect(await screen.findByRole('button', { name: 'Turn on' })).toBeInTheDocument()
  })

  it('shows no controls to guests', async () => {
    getLiveSettings.mockResolvedValue(OFF)
    show({ readOnly: true })
    expect(await screen.findByText('stock')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
