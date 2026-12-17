import apiClient from './apiClient'

// Project details for the current catalog (each catalog is one project)
const SLOW = { timeout: 120000 } // the first call may wait for the SQL warehouse to start

export const getProjectInfo = () => apiClient.get('/api/project/info', SLOW).then((r) => r.data)

export const updateProjectInfo = (changes) => apiClient.put('/api/project/info', changes, SLOW).then((r) => r.data)
