import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import LineagePage from './LineagePage'

vi.mock('../services/lineageService', () => ({
  getLineage: vi.fn(() =>
    Promise.resolve({
      layers: ['source', 'bronze', 'silver', 'gold', 'dashboard'],
      nodes: [
        { id: 'source:orders', layer: 'source', name: 'orders', details: { kind: 'file', file_count: 2, file_type: 'csv' } },
        { id: 'bronze:orders', layer: 'bronze', name: 'orders', details: { file_format: 'csv', enabled: true } },
        { id: 'silver:orders', layer: 'silver', name: 'orders', details: { checks: 2, primary_keys: ['order_id'] } },
        { id: 'gold:sales', layer: 'gold', name: 'sales', details: { sql: 'SELECT 1' } },
        { id: 'dashboard:Sales', layer: 'dashboard', name: 'Sales', details: { charts: ['Revenue'] } },
      ],
      edges: [
        { from: 'source:orders', to: 'bronze:orders' },
        { from: 'bronze:orders', to: 'silver:orders' },
        { from: 'silver:orders', to: 'gold:sales' },
        { from: 'gold:sales', to: 'dashboard:Sales' },
      ],
      warnings: [],
    }),
  ),
  getTableStats: vi.fn(() => Promise.resolve({ row_count: 1234, columns: ['order_id'], rows: [{ order_id: 1 }] })),
}))

const renderPage = () => render(<MemoryRouter><LineagePage /></MemoryRouter>)

describe('LineagePage', () => {
  it('draws one box per node and opens details with a live row count on click', async () => {
    renderPage()
    const silver = await screen.findByRole('button', { name: 'Silver orders' })
    expect(screen.getByRole('button', { name: 'Dashboards Sales' })).toBeInTheDocument()

    fireEvent.click(silver)
    const panel = screen.getByRole('complementary', { name: 'Node details' })
    expect(panel).toHaveTextContent('order_id')
    expect(await screen.findByText('1,234')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'sales' }))
    expect(screen.getByRole('complementary')).toHaveTextContent('Show SQL')
  })

  it('hides a layer when its chip is turned off', async () => {
    renderPage()
    await screen.findByRole('button', { name: 'Gold sales' })
    fireEvent.click(screen.getByRole('button', { name: /Gold · 1/ }))
    expect(screen.queryByRole('button', { name: 'Gold sales' })).not.toBeInTheDocument()
  })

  it('says when a search finds nothing', async () => {
    renderPage()
    await screen.findByRole('button', { name: 'Gold sales' })
    fireEvent.change(screen.getByLabelText('Find a table'), { target: { value: 'zzz' } })
    expect(screen.getByText(/No table matches/)).toBeInTheDocument()
  })
})
