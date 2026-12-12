import apiClient from './apiClient'

// Uploads and the uploads list may wait for the SQL warehouse to start, so allow 2 minutes
const SLOW_TIMEOUT_MS = 120000
// Let the browser set multipart/form-data with the right boundary (never send FormData as JSON)
const MULTIPART = { 'Content-Type': 'multipart/form-data' }

export const getUploadConfig = () => apiClient.get('/api/uploads/config').then((r) => r.data)

export const listUploads = (limit = 20) =>
  apiClient.get('/api/uploads', { params: { limit }, timeout: SLOW_TIMEOUT_MS }).then((r) => r.data)

export function previewFile(file) {
  const form = new FormData()
  form.append('file', file)
  return apiClient.post('/api/uploads/preview', form, { headers: MULTIPART }).then((r) => r.data)
}

export function uploadFile(file, sourceName) {
  const form = new FormData()
  form.append('file', file)
  form.append('source_name', sourceName)
  return apiClient
    .post('/api/uploads', form, { headers: MULTIPART, timeout: SLOW_TIMEOUT_MS })
    .then((r) => r.data)
}