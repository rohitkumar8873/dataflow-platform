import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SqlEditorPage from './SqlEditorPage'
import { deleteSavedQuery, formatSql, listSavedQueries, runSql, saveQuery } from '../services/sqlEditorService'
import { getRole } from '../services/authToken'

vi.mock('../services/sqlEditorService', () => ({
  runSql: vi.fn(), formatSql: vi.fn(), listSavedQueries: vi.fn(), saveQuery: vi.fn(), deleteSavedQuery: vi.fn(),
  listCatalogs: vi.fn(() => Promise.resolve(['dataflow'])), listSchemas: vi.fn(), listTables: vi.fn(), listColumns: vi.fn(),
}))
vi.mock('../services/authToken', () => ({ getRole: vi.fn(() => 'admin'), getWorkspace: vi.fn(() => null) }))
// A plain textarea stands in for CodeMirror here; SqlEditor.test.jsx covers the real editor
vi.mock('../components/sql/SqlEditor', () => ({
  default: ({ value, onChange, ref }) => {
    if (ref) ref.current = { runText: () => value, insert: (t) => onChange(value + t) }
    return <textarea aria-label="SQL editor" value={value} onChange={(e) => onChange(e.target.value)} />
  },
}))

const result = { columns: [{ name: 'n', type: 'int' }], rows: [[42]], row_count: 1, truncated: false, max_rows: 1000, elapsed_ms: 300 }

describe('SqlEditorPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    runSql.mockResolvedValue(result)
  })

  it('runs the query, shows rows and keeps it in history', async () => {
    render(<SqlEditorPage />)
    fireEvent.change(screen.getByLabelText('SQL editor'), { target: { value: 'SELECT 42 AS n' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText('42')).toBeInTheDocument()
    expect(runSql).toHaveBeenCalledWith('SELECT 42 AS n')
    fireEvent.click(screen.getByRole('button', { name: /History/ }))
    expect(screen.getByText(/1 rows/)).toBeInTheDocument()
  })

  it('shows Databricks errors', async () => {
    runSql.mockRejectedValue(new Error('[UNRESOLVED_COLUMN] A column `regin` cannot be resolved.'))
    render(<SqlEditorPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText(/regin/)).toBeInTheDocument()
  })

  it('opens tabs, formats and saves a query', async () => {
    formatSql.mockResolvedValue('SELECT\n  1')
    saveQuery.mockResolvedValue({})
    listSavedQueries.mockResolvedValue([{ name: 'One', sql: 'SELECT\n  1', updated_at: 'x' }])
    deleteSavedQuery.mockResolvedValue({})
    render(<SqlEditorPage />)
    fireEvent.click(screen.getByLabelText('New query tab'))
    expect(screen.getAllByRole('tab')).toHaveLength(2)
    fireEvent.change(screen.getByLabelText('SQL editor'), { target: { value: 'select 1' } })
    fireEvent.click(screen.getByRole('button', { name: /Format/ }))
    await waitFor(() => expect(screen.getByLabelText('SQL editor')).toHaveValue('SELECT\n  1'))
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }))
    fireEvent.change(screen.getByLabelText('Query name'), { target: { value: 'One' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save query' }))
    await waitFor(() => expect(saveQuery).toHaveBeenCalledWith('One', 'SELECT\n  1'))
    expect(await screen.findByRole('tab', { name: 'One' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Saved queries/ }))
    fireEvent.click(await screen.findByLabelText('Delete One'))
    await waitFor(() => expect(deleteSavedQuery).toHaveBeenCalledWith('One'))
  })

  it('is closed to guests', () => {
    getRole.mockReturnValue('guest')
    render(<SqlEditorPage />)
    expect(screen.getByText(/needs the admin login/)).toBeInTheDocument()
  })
})
