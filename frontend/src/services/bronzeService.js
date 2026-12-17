import apiClient from './apiClient'

// Calls that use the SQL warehouse or start pipelines can be slow on a cold start
const SLOW = { timeout: 120000 }
const enc = encodeURIComponent

export const listBronzeSources = () => apiClient.get('/api/bronze/sources', SLOW).then((r) => r.data)

export const registerBronzeSource = (sourceName) =>
  apiClient.post('/api/bronze/sources', { source_name: sourceName }, SLOW).then((r) => r.data)

export const setBronzeSourceEnabled = (sourceName, enabled) =>
  apiClient.patch(`/api/bronze/sources/${enc(sourceName)}`, { enabled }, SLOW).then((r) => r.data)

// Removing a source from Bronze (its files stay): check first, then delete with the source name typed again
export const getBronzeDeleteCheck = (sourceName) =>
  apiClient.get(`/api/bronze/sources/${enc(sourceName)}/delete-check`, SLOW).then((r) => r.data)

export const deleteBronzeSource = (sourceName, confirm) =>
  apiClient.post(`/api/bronze/sources/${enc(sourceName)}/delete`, { confirm }, SLOW).then((r) => r.data)

// Fired after a run starts or a stop is asked for, so the header status bar checks again at once
export const PIPELINE_EVENT = 'dataflow:pipeline-changed'
const changed = (data) => {
  window.dispatchEvent(new Event(PIPELINE_EVENT))
  return data
}

export const runBronzePipeline = (fullRefresh = false) =>
  apiClient.post('/api/bronze/pipeline/run', { full_refresh: fullRefresh }, SLOW).then((r) => changed(r.data))

export const stopBronzePipeline = () => apiClient.post('/api/bronze/pipeline/stop', {}, SLOW).then((r) => changed(r.data))

export const getBronzeStatus = () => apiClient.get('/api/bronze/pipeline/status', SLOW).then((r) => r.data)

export const previewBronzeTable = (sourceName, limit = 50) =>
  apiClient
    .get(`/api/bronze/tables/${enc(sourceName)}/preview`, { ...SLOW, params: { limit } })
    .then((r) => r.data)