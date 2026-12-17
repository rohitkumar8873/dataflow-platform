import apiClient from './apiClient'

// Databricks AI/BI dashboards embedded live. The service principal's secret is sent once to the backend,
// which keeps it in the Databricks secret scope; the browser only ever gets one-hour viewer tokens.
const SLOW = { timeout: 120000 }

export const getBiDashboards = () => apiClient.get('/api/bi', SLOW).then((r) => r.data)

export const getAvailableDashboards = () => apiClient.get('/api/bi/available', SLOW).then((r) => r.data.dashboards)

export const addBiDashboard = (body) => apiClient.post('/api/bi', body, SLOW).then((r) => r.data)

export const updateBiDashboard = (id, changes) =>
  apiClient.put(`/api/bi/${encodeURIComponent(id)}`, changes, SLOW).then((r) => r.data)

export const removeBiDashboard = (id) => apiClient.delete(`/api/bi/${encodeURIComponent(id)}`).then((r) => r.data)

export const connectServicePrincipal = (clientId, secret) =>
  apiClient.post('/api/bi/connect', { client_id: clientId, secret }, SLOW).then((r) => r.data)

export const disconnectServicePrincipal = () => apiClient.delete('/api/bi/connect').then((r) => r.data)

export const getEmbed = (id) => apiClient.get(`/api/bi/${encodeURIComponent(id)}/embed`, SLOW).then((r) => r.data)
