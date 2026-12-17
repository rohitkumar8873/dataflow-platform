import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ShowcasePage from './ShowcasePage'
import * as svc from '../services/showcaseService'

vi.mock('../services/authToken', () => ({ getRole: vi.fn(() => 'admin') }))
vi.mock('../services/showcaseService', () => ({
  getShowcase: vi.fn(),
  saveShowcase: vi.fn(),
  getDrafts: vi.fn(),
  getPreview: vi.fn(),
  uploadImage: vi.fn(),
  deleteImage: vi.fn(),
  getVercelStatus: vi.fn(),
  connectVercel: vi.fn(),
  disconnectVercel: vi.fn(),
  deploySite: vi.fn(),
  downloadSiteZip: vi.fn(),
  getAskSettings: vi.fn(() => new Promise(() => {})), // the Ask panel has its own tests
  saveAskSettings: vi.fn(),
  rotateAskKey: vi.fn(),
  turnOffAsk: vi.fn(),
  getLiveSettings: vi.fn(() => new Promise(() => {})), // the Live panel has its own tests
  saveLiveSettings: vi.fn(),
  rotateLiveKey: vi.fn(),
  turnOffLive: vi.fn(),
}))

const stored = {
  sections: { agenda: 'My agenda', phases: '' },
  errors: [],
  images: [],
  vercel_project: '',
  last_url: '',
  fields: [
    { key: 'agenda', title: 'Agenda', hint: 'What it does' },
    { key: 'phases', title: 'Phases', hint: 'One per line' },
  ],
  image_kinds: { dashboard: 'Dashboard', page: 'Screenshot' },
}

beforeEach(() => {
  vi.clearAllMocks()
  svc.getShowcase.mockResolvedValue(stored)
  svc.getVercelStatus.mockResolvedValue({ connected: false, project: '', last_url: '' })
})

describe('ShowcasePage', () => {
  it('fills only empty sections from the project, then saves', async () => {
    svc.getDrafts.mockResolvedValue({ sections: { agenda: 'Draft agenda', phases: '- Ingest' }, diagrams: { pipeline: 'flowchart LR', model: '' } })
    svc.saveShowcase.mockImplementation((sections, errors) => Promise.resolve({ ...stored, sections, errors }))
    render(<ShowcasePage />)
    expect(await screen.findByLabelText('Agenda')).toHaveValue('My agenda')

    fireEvent.click(screen.getByRole('button', { name: /Fill empty sections/ }))
    expect(await screen.findByText(/Filled 1 empty section/)).toBeInTheDocument()
    expect(screen.getByLabelText('Agenda')).toHaveValue('My agenda')
    expect(screen.getByLabelText('Phases')).toHaveValue('- Ingest')

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(svc.saveShowcase).toHaveBeenCalledWith({ agenda: 'My agenda', phases: '- Ingest' }, []))
    expect(await screen.findByRole('button', { name: 'Saved' })).toBeDisabled()
  })

  it('sends the Vercel token once and clears the box', async () => {
    svc.connectVercel.mockResolvedValue({ connected: true, project: 'my-site' })
    render(<ShowcasePage />)
    fireEvent.change(await screen.findByLabelText('Vercel project name'), { target: { value: 'my-site' } })
    fireEvent.change(screen.getByLabelText('Vercel token'), { target: { value: 'secret-token' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save token' }))
    await waitFor(() => expect(svc.connectVercel).toHaveBeenCalledWith('secret-token', 'my-site'))
    expect(await screen.findByRole('button', { name: 'Deploy to Vercel' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Vercel token')).not.toBeInTheDocument()
  })
})
