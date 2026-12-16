import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import DeleteSourcePanel from './DeleteSourcePanel'
import { deleteSource, getDeleteCheck } from '../../services/sourceService'

vi.mock('../../services/sourceService', () => ({ getDeleteCheck: vi.fn(), deleteSource: vi.fn() }))

const CHECK = {
  source_name: 'weather_delhi', files: 1, bytes: 569, landing_dir: '/Volumes/demo1/landing/raw_files/weather_delhi',
  bronze_table: 'demo1.bronze.weather_delhi', blockers: [],
}

describe('DeleteSourcePanel', () => {
  it('shows what goes, and deletes only after the name is typed', async () => {
    getDeleteCheck.mockResolvedValue(CHECK)
    deleteSource.mockResolvedValue({ ...CHECK, deleted_files: 1, note: 'x' })
    const onDeleted = vi.fn()
    render(<DeleteSourcePanel sourceName="weather_delhi" onDeleted={onDeleted} />)
    fireEvent.click(screen.getByRole('button', { name: /Delete source/ }))
    expect(await screen.findByText(/1 landed file\(s\), 569 B/)).toBeInTheDocument()
    expect(screen.getByText(/removed the next time the pipeline runs/)).toBeInTheDocument()

    const go = screen.getByRole('button', { name: 'Delete for good' })
    expect(go).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'weather' } })
    expect(go).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'weather_delhi' } })
    fireEvent.click(go)
    await waitFor(() => expect(deleteSource).toHaveBeenCalledWith('weather_delhi', 'weather_delhi'))
    expect(onDeleted).toHaveBeenCalledWith(expect.objectContaining({ deleted_files: 1 }))
  })

  it('explains blockers and offers no delete button', async () => {
    getDeleteCheck.mockResolvedValue({ ...CHECK, blockers: ["Silver rules for 'weather_delhi'. Delete them on the Silver page first."] })
    render(<DeleteSourcePanel sourceName="weather_delhi" />)
    fireEvent.click(screen.getByRole('button', { name: /Delete source/ }))
    expect(await screen.findByText(/Silver rules for 'weather_delhi'/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete for good' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: /Delete source/ })).toBeInTheDocument()
  })
})
