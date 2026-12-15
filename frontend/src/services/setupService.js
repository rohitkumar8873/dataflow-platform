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


// Downloads the generated Databricks Asset Bundle (no credentials inside) for the current catalog.
async function saveZip(path, fallbackName) {
  const response = await apiClient.get(path, { responseType: 'blob', timeout: 120000 })
  const match = /filename="([^"]+)"/.exec(response.headers?.['content-disposition'] || '')
  const url = URL.createObjectURL(response.data)
  const link = document.createElement('a')
  link.href = url
  link.download = match ? match[1] : fallbackName
  link.click()
  URL.revokeObjectURL(url)
}

export const downloadBundle = () => saveZip('/api/setup/bundle', 'dataflow_bundle.zip')

// Bundle + every saved config of the current catalog as JSON (no credentials inside).
export const downloadProject = () => saveZip('/api/setup/project', 'dataflow_project.zip')
