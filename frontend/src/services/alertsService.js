import apiClient from './apiClient'

// Reads run history (event log) and the schedule job, so allow for a cold warehouse
const SLOW = { timeout: 120000 }

// Fired by the Alerts page after it reloads, so the header badge shows the same count
export const ALERTS_EVENT = 'dataflow:alerts-changed'

export const getAlerts = () => apiClient.get('/api/alerts', SLOW).then((r) => r.data)
