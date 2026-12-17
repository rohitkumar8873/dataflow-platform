import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import DeleteConfigPanel from './DeleteConfigPanel'

const setup = (check, remove = vi.fn().mockResolvedValue({ deleted: true })) => {
  const load = vi.fn().mockResolvedValue(check)
  const onDeleted = vi.fn()
  render(
    <DeleteConfigPanel name="geo" buttonText="Delete Silver rules…" title="Delete the Silver rules for"
      load={load} remove={remove} describe={(c) => [`The table ${c.silver_table}`]} onDeleted={onDeleted} />,
  )
  return { load, remove, onDeleted }
}

describe('DeleteConfigPanel', () => {
  it('checks first, then deletes only after the name is typed', async () => {
    const { load, remove, onDeleted } = setup({ silver_table: 'c.silver.geo', blockers: [] })
    fireEvent.click(screen.getByRole('button', { name: /Delete Silver rules/ }))
    expect(await screen.findByText('The table c.silver.geo')).toBeInTheDocument()
    expect(load).toHaveBeenCalledWith('geo')
    const go = screen.getByRole('button', { name: 'Delete for good' })
    expect(go).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Geo ' } })
    fireEvent.click(go)
    expect(await screen.findByRole('button', { name: /Delete Silver rules/ })).toBeInTheDocument() // closed again
    expect(remove).toHaveBeenCalledWith('geo', 'Geo ')
    expect(onDeleted).toHaveBeenCalledWith({ deleted: true })
  })

  it('shows what blocks it and offers no delete', async () => {
    setup({ silver_table: 'x', blockers: ["Gold table 'geo_by_day' is built from it. Delete it on the Gold page first."] })
    fireEvent.click(screen.getByRole('button', { name: /Delete Silver rules/ }))
    expect(await screen.findByText(/geo_by_day/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete for good' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: /Delete Silver rules/ })).toBeInTheDocument()
  })

  it('shows a refused delete', async () => {
    setup({ silver_table: 'x', blockers: [] }, vi.fn().mockRejectedValue(new Error('The pipeline is running.')))
    fireEvent.click(screen.getByRole('button', { name: /Delete Silver rules/ }))
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'geo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete for good' }))
    expect(await screen.findByText('The pipeline is running.')).toBeInTheDocument()
  })
})
