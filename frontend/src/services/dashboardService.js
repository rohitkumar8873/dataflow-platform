import apiClient from './apiClient'

// Chart queries run on the SQL warehouse, which can be slow to wake up
const SLOW = { timeout: 120000 }
const enc = encodeURIComponent

export const getChartOptions = () => apiClient.get('/api/dashboards/options').then((r) => r.data)

export const getGoldTables = () => apiClient.get('/api/dashboards/gold-tables', SLOW).then((r) => r.data)

// export const getChartData = (chart) => apiClient.post('/api/dashboards/chart-data', chart, SLOW).then((r) => r.data)
// The Free Edition warehouse is tiny (2X-Small), so chart queries run one at a time instead of all at once.
// The same chart asked for twice while still loading (React dev mode does this) shares one request.
let queue = Promise.resolve()
const inFlight = new Map()

export function getChartData(chart) {
  const key = JSON.stringify(chart)
  if (!inFlight.has(key)) {
    const request = queue.then(() => apiClient.post('/api/dashboards/chart-data', chart, SLOW)).then((r) => r.data)
    queue = request.catch(() => {}) // a failed chart must not block the next one
    const done = () => inFlight.delete(key)
    request.then(done, done)
    inFlight.set(key, request)
  }
  return inFlight.get(key)
}
export const listDashboards = () => apiClient.get('/api/dashboards', SLOW).then((r) => r.data)

export const saveDashboard = (name, charts) =>
  apiClient.put(`/api/dashboards/${enc(name)}`, { charts }, SLOW).then((r) => r.data)

export const deleteDashboard = (name) => apiClient.delete(`/api/dashboards/${enc(name)}`, SLOW).then((r) => r.data)
// Read-only links. The token comes back only when a link is made; the server keeps just its hash.
export const listShares = (name) => apiClient.get(`/api/dashboards/${enc(name)}/shares`, SLOW).then((r) => r.data)
export const createShare = (name, days) =>
  apiClient.post(`/api/dashboards/${enc(name)}/shares`, { days }, SLOW).then((r) => r.data)
export const revokeShare = (name, shareId) =>
  apiClient.delete(`/api/dashboards/${enc(name)}/shares/${enc(shareId)}`, SLOW).then((r) => r.data)
export const getSharedDashboard = (catalog, token) =>
  apiClient.get(`/api/public/dashboards/${enc(catalog)}/${enc(token)}`, SLOW).then((r) => r.data)
export const shareUrl = (share) => `${window.location.origin}/share/${share.catalog}/${share.token}`
