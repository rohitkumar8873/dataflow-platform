import apiClient from './apiClient'

// The database password only goes to our backend, which keeps it in a Databricks secret scope.
// An empty password means "use the login already saved for this source".
const connectionOf = (form) => ({
  engine: form.engine,
  host: form.host.trim(),
  port: form.port ? Number(form.port) : null,
  database: form.database.trim(),
  user: form.user.trim(),
  password: form.password || null,
  tls: form.tls,
})

const SLOW = { timeout: 180000 } // a sleeping warehouse or a far-away database can take a while

export const listDbEngines = () => apiClient.get('/api/db-sources/engines').then((r) => r.data)

export const browseDatabase = (form, sourceName) =>
  apiClient.post('/api/db-sources/browse', { connection: connectionOf(form), source_name: sourceName || null }, SLOW)
    .then((r) => r.data)

export const previewDbTable = (form, schemaName, table, sourceName) =>
  apiClient.post('/api/db-sources/preview',
    { connection: connectionOf(form), schema_name: schemaName, table, source_name: sourceName || null }, SLOW)
    .then((r) => r.data)

export const saveDbSource = (name, form, choice) =>
  apiClient.put(`/api/db-sources/saved/${encodeURIComponent(name)}`, { connection: connectionOf(form), ...choice }, SLOW)
    .then((r) => r.data)

export const listSavedDbSources = () => apiClient.get('/api/db-sources/saved', SLOW).then((r) => r.data)

export const updateDbSource = (name, changes) =>
  apiClient.patch(`/api/db-sources/saved/${encodeURIComponent(name)}`, changes, SLOW).then((r) => r.data)

export const pullDbSource = (name, runPipeline = true) =>
  apiClient.post(`/api/db-sources/saved/${encodeURIComponent(name)}/pull`, { run_pipeline: runPipeline }, { timeout: 600000 })
    .then((r) => r.data)

export const resetDbWatermark = (name) =>
  apiClient.post(`/api/db-sources/saved/${encodeURIComponent(name)}/reset-watermark`, {}, SLOW).then((r) => r.data)

export const removeDbSource = (name) =>
  apiClient.delete(`/api/db-sources/saved/${encodeURIComponent(name)}`, SLOW).then((r) => r.data)
