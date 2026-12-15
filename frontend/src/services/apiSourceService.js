import apiClient from './apiClient'

// The API key is only sent to our backend, which stores it in a Databricks secret scope.
export const fetchApiSource = (form) =>
  apiClient.post('/api/api-sources/fetch', { ...form, api_key: form.api_key || null }, { timeout: 120000 }).then((r) => r.data)

export const forgetApiKey = (sourceName) =>
  apiClient.delete(`/api/api-sources/${encodeURIComponent(sourceName)}/key`).then((r) => r.data)
