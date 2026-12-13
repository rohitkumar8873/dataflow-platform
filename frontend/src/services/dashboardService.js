import apiClient from './apiClient'

// Chart queries run on the SQL warehouse, which can be slow to wake up
const SLOW = { timeout: 120000 }
const enc = encodeURIComponent

export const getChartOptions = () => apiClient.get('/api/dashboards/options').then((r) => r.data)

export const getGoldTables = () => apiClient.get('/api/dashboards/gold-tables', SLOW).then((r) => r.data)

export const getChartData = (chart) => apiClient.post('/api/dashboards/chart-data', chart, SLOW).then((r) => r.data)

export const listDashboards = () => apiClient.get('/api/dashboards', SLOW).then((r) => r.data)

export const saveDashboard = (name, charts) =>
  apiClient.put(`/api/dashboards/${enc(name)}`, { charts }, SLOW).then((r) => r.data)

export const deleteDashboard = (name) => apiClient.delete(`/api/dashboards/${enc(name)}`, SLOW).then((r) => r.data)