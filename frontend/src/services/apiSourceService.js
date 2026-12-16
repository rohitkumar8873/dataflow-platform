import apiClient from './apiClient'

// The API key is only sent to our backend, which stores it in a Databricks secret scope.
const withKey = (form) => ({ ...form, api_key: form.api_key || null })

export const fetchApiSource = (form) =>
  apiClient.post('/api/api-sources/fetch', withKey(form), { timeout: 120000 }).then((r) => r.data)

export const detectApiRecords = (form) =>
  apiClient.post('/api/api-sources/detect', withKey(form), { timeout: 120000 }).then((r) => r.data)

export const startNotebookRun = (form) =>
  apiClient.post('/api/api-sources/notebook-runs', withKey(form), { timeout: 120000 }).then((r) => r.data)

export const getNotebookRun = (runId) =>
  apiClient.get(`/api/api-sources/notebook-runs/${encodeURIComponent(runId)}`).then((r) => r.data)

export const forgetApiKey = (sourceName) =>
  apiClient.delete(`/api/api-sources/${encodeURIComponent(sourceName)}/key`).then((r) => r.data)
