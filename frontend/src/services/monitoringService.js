import apiClient from './apiClient'

// The first load after a backend restart reads the event log through the SQL warehouse,
// which can take a while (or minutes if the warehouse is waking up). Later loads are cached.
const SLOW = { timeout: 120000 }

export const getRuns = (limit = 10) =>
  apiClient.get('/api/monitoring/runs', { ...SLOW, params: { limit } }).then((r) => r.data)

export const getRun = (updateId) =>
  apiClient.get(`/api/monitoring/runs/${encodeURIComponent(updateId)}`, SLOW).then((r) => r.data)
// How every Silver check did across the latest runs (reuses the cached run summaries)
export const getQualityHistory = (limit = 10) =>
  apiClient.get('/api/monitoring/quality', { ...SLOW, params: { limit } }).then((r) => r.data)
