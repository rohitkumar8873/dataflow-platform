import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PipelineStatusBar from './PipelineStatusBar'
import { getBronzeStatus, stopBronzePipeline } from '../../services/bronzeService'
import { clearToken, saveToken } from '../../services/authToken'

vi.mock('../../services/bronzeService', () => ({
  PIPELINE_EVENT: 'dataflow:pipeline-changed',
  getBronzeStatus: vi.fn(),
  stopBronzePipeline: vi.fn(() => Promise.resolve({ state: 'STOPPING' })),
}))

const running = { update: { update_id: 'u1', state: 'RUNNING', is_active: true, creation_time: Date.now() - 65000 } }

describe('PipelineStatusBar', () => {
  afterEach(() => {
    clearToken()
    vi.clearAllMocks()
  })

  it('shows nothing while the pipeline is idle', async () => {
    getBronzeStatus.mockResolvedValue({ update: { update_id: 'u0', state: 'COMPLETED', is_active: false } })
    const { container } = render(<PipelineStatusBar />)
    await waitFor(() => expect(getBronzeStatus).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('shows a running pipeline and stops it after a confirm', async () => {
    getBronzeStatus.mockResolvedValue(running)
    render(<PipelineStatusBar />)
    expect(await screen.findByText('Pipeline running')).toBeInTheDocument()
    expect(screen.getByText(/RUNNING · 1:0\d/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(stopBronzePipeline).not.toHaveBeenCalled() // asks first
    fireEvent.click(screen.getByRole('button', { name: 'Yes, stop' }))
    await waitFor(() => expect(stopBronzePipeline).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Stopping pipeline…')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()
  })

  it('does not offer Stop to a read-only guest', async () => {
    saveToken({ token: 't', expires_at: 2000000000, role: 'guest' })
    getBronzeStatus.mockResolvedValue(running)
    render(<PipelineStatusBar />)
    expect(await screen.findByText('Pipeline running')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument()
  })
})
