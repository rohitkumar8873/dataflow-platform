import apiClient from './apiClient'

// Saving deploys the pipeline first, and reads can wait for the workspace, so allow 2 minutes
const SLOW = { timeout: 120000 }

export const getSchedule = () => apiClient.get('/api/schedule', SLOW).then((r) => r.data)
export const saveSchedule = (schedule) => apiClient.put('/api/schedule', schedule, SLOW).then((r) => r.data)
export const pauseSchedule = (paused) => apiClient.post('/api/schedule/pause', { paused }, SLOW).then((r) => r.data)
export const deleteSchedule = () => apiClient.delete('/api/schedule', SLOW).then((r) => r.data)
