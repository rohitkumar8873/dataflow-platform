import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SqlEditorPage from './SqlEditorPage'
import { deleteSavedQuery, formatSql, listSavedQueries, runSql, saveQuery, splitSql } from '../services/sqlEditorService'
import { getRole } from '../services/authToken'

vi.mock('../services/sqlEditorService', () => ({
  runSql: vi.fn(), splitSql: vi.fn(), formatSql: vi.fn(), listSavedQueries: vi.fn(), saveQuery: vi.fn(), deleteSavedQuery: vi.fn(),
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
    splitSql.mockImplementation((sql) => Promise.resolve(sql.split(';').map((s) => s.trim()).filter(Boolean).map((s) => ({ sql: s, line: 1 }))))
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

  it('runs several statements one by one, each with its own result', async () => {
    runSql.mockImplementation((sql) => Promise.resolve({ ...result, rows: [[sql.endsWith('1') ? 1 : 2]] }))
    render(<SqlEditorPage />)
    fireEvent.change(screen.getByLabelText('SQL editor'), { target: { value: 'SELECT 1; SELECT 2;' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run' }))
    const second = await screen.findByRole('tab', { name: /Result 2 · 1 rows/ })
    expect(second).toHaveAttribute('aria-selected', 'true')
    expect(runSql.mock.calls.map((c) => c[0])).toEqual(['SELECT 1', 'SELECT 2'])
    expect(screen.getByRole('cell', { name: '2' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Result 1/ }))
    expect(screen.queryByRole('cell', { name: '2' })).not.toBeInTheDocument()
  })

  it('stops at the first failing statement and skips the rest', async () => {
    runSql.mockResolvedValueOnce(result).mockRejectedValueOnce(new Error('[TABLE_OR_VIEW_NOT_FOUND] nope'))
    render(<SqlEditorPage />)
    fireEvent.change(screen.getByLabelText('SQL editor'), { target: { value: 'SELECT 1; SELECT x; SELECT 3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText(/Statement 2 \(line 1\): \[TABLE_OR_VIEW_NOT_FOUND\]/)).toBeInTheDocument()
    expect(runSql).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('tab', { name: /Result 3 · not run/ }))
    expect(screen.getByText(/Not run, because an earlier statement failed/)).toBeInTheDocument()
  })

  it('runs nothing when the check refuses a statement', async () => {
    splitSql.mockRejectedValue(new Error('Statement 2 (line 2): read-only. Nothing was run.'))
    render(<SqlEditorPage />)
    fireEvent.change(screen.getByLabelText('SQL editor'), { target: { value: 'SELECT 1;\nDROP TABLE a.b.c' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText(/Nothing was run/)).toBeInTheDocument()
    expect(runSql).not.toHaveBeenCalled()
  })

  it('is closed to guests', () => {
    getRole.mockReturnValue('guest')
    render(<SqlEditorPage />)
    expect(screen.getByText(/needs the admin login/)).toBeInTheDocument()
  })
})
