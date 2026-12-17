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

// Saved API sources: fetched again by hand or before every scheduled pipeline run
export const listSavedApiSources = () =>
  apiClient.get('/api/api-sources/saved', { timeout: 120000 }).then((r) => r.data)

export const saveApiSource = (name, config) =>
  apiClient.put(`/api/api-sources/saved/${encodeURIComponent(name)}`, config, { timeout: 180000 }).then((r) => r.data)

export const setApiOnSchedule = (name, onSchedule) =>
  apiClient.patch(`/api/api-sources/saved/${encodeURIComponent(name)}`, { on_schedule: onSchedule }, { timeout: 180000 }).then((r) => r.data)

export const runSavedApiSource = (name, runPipeline) =>
  apiClient.post(`/api/api-sources/saved/${encodeURIComponent(name)}/run`, { run_pipeline: runPipeline }, { timeout: 120000 }).then((r) => r.data)

export const resetApiWatermark = (name) =>
  apiClient.post(`/api/api-sources/saved/${encodeURIComponent(name)}/reset-watermark`).then((r) => r.data)

export const removeSavedApiSource = (name) =>
  apiClient.delete(`/api/api-sources/saved/${encodeURIComponent(name)}`, { timeout: 180000 }).then((r) => r.data)
