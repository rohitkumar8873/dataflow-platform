import apiClient from './apiClient'

// The GitHub token goes only to our backend, which keeps it in the Databricks secret scope.
export const getGitHubStatus = () => apiClient.get('/api/github/status').then((r) => r.data)

export const connectGitHub = (repo, token) =>
  apiClient.post('/api/github/connect', { repo, token }, { timeout: 60000 }).then((r) => r.data)

export const disconnectGitHub = () => apiClient.delete('/api/github/connect').then((r) => r.data)

export const pushToGitHub = (message) =>
  apiClient.post('/api/github/push', { message: message || null }, { timeout: 120000 }).then((r) => r.data)
