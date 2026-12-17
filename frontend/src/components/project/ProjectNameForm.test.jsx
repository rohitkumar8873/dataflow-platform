import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProjectNameForm from './ProjectNameForm'
import MainLayout from '../../layouts/MainLayout'
import { getProjectInfo, updateProjectInfo } from '../../services/projectService'

vi.mock('../../services/projectService', () => ({ getProjectInfo: vi.fn(), updateProjectInfo: vi.fn() }))
vi.mock('../Sidebar', () => ({ default: () => null }))
vi.mock('../CatalogBadge', () => ({ default: () => null }))
vi.mock('../pipeline/PipelineStatusBar', () => ({ default: () => null }))
vi.mock('../alerts/AlertsBell', () => ({ default: () => null }))

const layout = () => render(
  <MemoryRouter initialEntries={['/']}>
    <Routes><Route element={<MainLayout />}><Route path="/" element={<p>Overview page</p>} /></Route></Routes>
  </MemoryRouter>,
)

describe('project name', () => {
  beforeEach(() => vi.clearAllMocks())

  it('asks for a name on the first visit, then shows the app with the name on top', async () => {
    getProjectInfo.mockResolvedValue({ catalog: 'demo1', name: '', tagline: '', named: false })
    updateProjectInfo.mockResolvedValue({ catalog: 'demo1', name: 'Quake watch', tagline: '', named: true })
    layout()
    expect(await screen.findByText('Name your project')).toBeInTheDocument()
    expect(screen.queryByText('Overview page')).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Project name' }), { target: { value: 'Quake watch' } })
    fireEvent.click(screen.getByRole('button', { name: 'Start the project' }))
    expect(await screen.findByText('Overview page')).toBeInTheDocument()
    expect(screen.getByText('Quake watch')).toBeInTheDocument()
    expect(updateProjectInfo).toHaveBeenCalledWith({ name: 'Quake watch', tagline: '' })
  })

  it('does not block the app when the details cannot be read', async () => {
    getProjectInfo.mockRejectedValue(new Error('no metadata schema'))
    layout()
    expect(await screen.findByText('Overview page')).toBeInTheDocument()
  })

  it('edits the name in Settings and shows errors', async () => {
    updateProjectInfo.mockRejectedValue(new Error('Give the project a name.'))
    render(<ProjectNameForm info={{ catalog: 'demo1', name: 'Old', tagline: '' }} />)
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Give the project a name.')).toBeInTheDocument()
  })
})
