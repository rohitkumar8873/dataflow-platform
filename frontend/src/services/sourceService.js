import apiClient from './apiClient'

// These read the audit table through the SQL warehouse, which may need time to start
const SLOW = { timeout: 120000 }

export const listSources = () => apiClient.get('/api/sources', SLOW).then((r) => r.data)

export const listSourceFiles = (sourceName) =>
  apiClient.get(`/api/sources/${encodeURIComponent(sourceName)}/files`, SLOW).then((r) => r.data)