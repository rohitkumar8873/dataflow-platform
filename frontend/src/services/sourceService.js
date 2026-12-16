import apiClient from './apiClient'

// These read the audit table through the SQL warehouse, which may need time to start
const SLOW = { timeout: 120000 }

export const listSources = () => apiClient.get('/api/sources', SLOW).then((r) => r.data)

export const listSourceFiles = (sourceName) =>
  apiClient.get(`/api/sources/${encodeURIComponent(sourceName)}/files`, SLOW).then((r) => r.data)
// What deleting would remove, and anything that blocks it. Changes nothing.
export const getDeleteCheck = (sourceName) =>
  apiClient.get(`/api/sources/${encodeURIComponent(sourceName)}/delete-check`, SLOW).then((r) => r.data)

// confirm = the source name typed again
export const deleteSource = (sourceName, confirm) =>
  apiClient.post(`/api/sources/${encodeURIComponent(sourceName)}/delete`, { confirm }, SLOW).then((r) => r.data)
