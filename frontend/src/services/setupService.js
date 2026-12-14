import apiClient from './apiClient'

// What exists in the current workspace (Databricks API only: the SQL warehouse is not started)
export async function getSetupStatus() {
  const { data } = await apiClient.get('/api/setup/status', { timeout: 60000 })
  return data
}

// Creates whatever is missing and deploys the pipeline. The warehouse may need a minute to start.
export async function runWorkspaceSetup() {
  const { data } = await apiClient.post('/api/setup/workspace', {}, { timeout: 300000 })
  return data
}
