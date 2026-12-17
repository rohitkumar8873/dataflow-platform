import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import NodePanel from './NodePanel'
import { getTableStats } from '../../services/lineageService'

vi.mock('../../services/lineageService', () => ({ getTableStats: vi.fn(() => Promise.resolve({ row_count: 1 })) }))

const external = {
  id: 'silver:crm.customers',
  layer: 'silver',
  name: 'crm.customers',
  details: { table: '`crm`.`silver`.`customers`', catalog: 'crm', external: true },
}
const graph = { nodes: [external, { id: 'gold:sales', layer: 'gold', name: 'sales', details: {} }], edges: [{ from: external.id, to: 'gold:sales' }] }

describe('NodePanel for a Silver table from another catalog', () => {
  it('names the catalog and does not read rows or offer the Silver page', () => {
    render(<MemoryRouter><NodePanel node={external} graph={graph} onSelect={() => {}} onClose={() => {}} /></MemoryRouter>)
    const panel = screen.getByRole('complementary', { name: 'Node details' })
    expect(panel).toHaveTextContent('another catalog')
    expect(panel).toHaveTextContent('sales')
    expect(screen.queryByRole('button', { name: /Open Silver page/ })).not.toBeInTheDocument()
    expect(getTableStats).not.toHaveBeenCalled()
  })
})
