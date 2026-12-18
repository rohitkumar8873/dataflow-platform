import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import CatalogBrowser from './CatalogBrowser'
import { listCatalogs, listColumns, listSchemas, listTables } from '../../services/sqlEditorService'

vi.mock('../../services/sqlEditorService', () => ({
  listCatalogs: vi.fn(), listSchemas: vi.fn(), listTables: vi.fn(), listColumns: vi.fn(),
}))

describe('CatalogBrowser', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listCatalogs.mockResolvedValue(['dataflow', 'samples'])
    listSchemas.mockResolvedValue(['gold'])
    listTables.mockResolvedValue([{ name: 'sales by city', kind: 'table' }, { name: 'v_top', kind: 'view' }])
    listColumns.mockResolvedValue([{ name: 'city', type: 'string' }])
  })

  it('opens catalog, schema and table, inserts names and feeds autocomplete', async () => {
    const onInsert = vi.fn()
    const onSchemaChange = vi.fn()
    render(<CatalogBrowser onInsert={onInsert} onSchemaChange={onSchemaChange} defaultCatalog="dataflow" />)
    expect(await screen.findByText('project')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Open dataflow'))
    fireEvent.click(await screen.findByLabelText('Open gold'))
    expect(listTables).toHaveBeenCalledWith('dataflow', 'gold')
    fireEvent.click(await screen.findByText('sales by city'))
    expect(onInsert).toHaveBeenCalledWith('dataflow.gold.`sales by city`')
    fireEvent.click(screen.getByLabelText('Open sales by city'))
    fireEvent.click(await screen.findByText('city'))
    expect(onInsert).toHaveBeenLastCalledWith('city')
    await waitFor(() => expect(onSchemaChange).toHaveBeenLastCalledWith({ dataflow: { gold: { 'sales by city': ['city'], v_top: [] } } }))

    fireEvent.change(screen.getByLabelText('Filter catalogs'), { target: { value: 'v_' } })
    expect(screen.queryByText('sales by city')).not.toBeInTheDocument()
    expect(screen.getByText('v_top')).toBeInTheDocument()
  })

  it('shows errors from Databricks', async () => {
    listCatalogs.mockRejectedValue(new Error('PERMISSION_DENIED'))
    render(<CatalogBrowser onInsert={vi.fn()} />)
    expect(await screen.findByText('PERMISSION_DENIED')).toBeInTheDocument()
  })
})
