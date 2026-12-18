import apiClient from './apiClient'

// SQL Editor: read-only queries over every catalog. The backend checks every query before it runs.
const LONG = { timeout: 180000 } // the warehouse may need a minute to start, and queries may run up to 2 minutes

export const runSql = (sql) => apiClient.post('/api/sql/run', { sql }, LONG).then((r) => r.data)
// Splits editor text into statements and checks all of them before any runs
export const splitSql = (sql) => apiClient.post('/api/sql/split', { sql }, LONG).then((r) => r.data.statements)
export const formatSql = (sql) => apiClient.post('/api/sql/format', { sql }).then((r) => r.data.sql)

export const listCatalogs = () => apiClient.get('/api/sql/catalogs', LONG).then((r) => r.data)
export const listSchemas = (catalog) => apiClient.get('/api/sql/schemas', { params: { catalog }, ...LONG }).then((r) => r.data)
export const listTables = (catalog, schema) =>
  apiClient.get('/api/sql/tables', { params: { catalog, schema }, ...LONG }).then((r) => r.data)
export const listColumns = (catalog, schema, table) =>
  apiClient.get('/api/sql/columns', { params: { catalog, schema, table }, ...LONG }).then((r) => r.data)

export const listSavedQueries = () => apiClient.get('/api/sql/saved', LONG).then((r) => r.data)
export const saveQuery = (name, sql) =>
  apiClient.put(`/api/sql/saved/${encodeURIComponent(name)}`, { sql }, LONG).then((r) => r.data)
export const deleteSavedQuery = (name) =>
  apiClient.delete(`/api/sql/saved/${encodeURIComponent(name)}`, LONG).then((r) => r.data)
