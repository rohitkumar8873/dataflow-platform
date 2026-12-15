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
export async function downloadBundle() {
  const response = await apiClient.get('/api/setup/bundle', { responseType: 'blob', timeout: 60000 })
  const match = /filename="([^"]+)"/.exec(response.headers?.['content-disposition'] || '')
  const url = URL.createObjectURL(response.data)
  const link = document.createElement('a')
  link.href = url
  link.download = match ? match[1] : 'dataflow_bundle.zip'
  link.click()
  URL.revokeObjectURL(url)
}
