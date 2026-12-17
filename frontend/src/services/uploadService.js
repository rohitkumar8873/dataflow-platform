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
// Column stats and suggested Silver rules for a chosen file (nothing is stored)
export function profileFile(file) {
  const form = new FormData()
  form.append('file', file)
  return apiClient
    .post('/api/uploads/profile', form, { headers: MULTIPART, timeout: SLOW_TIMEOUT_MS })
    .then((r) => r.data)
}

// The same profile for the latest file already landed for a source (read back from the volume)
export const profileSource = (sourceName) =>
  apiClient
    .get(`/api/uploads/sources/${encodeURIComponent(sourceName)}/profile`, { timeout: SLOW_TIMEOUT_MS })
    .then((r) => r.data)

// Deleting one uploaded file: check first (changes nothing), then delete with the file name typed again
export const getUploadDeleteCheck = (uploadId) =>
  apiClient.get(`/api/uploads/${encodeURIComponent(uploadId)}/delete-check`, { timeout: SLOW_TIMEOUT_MS }).then((r) => r.data)

export const deleteUpload = (uploadId, confirm) =>
  apiClient
    .post(`/api/uploads/${encodeURIComponent(uploadId)}/delete`, { confirm }, { timeout: SLOW_TIMEOUT_MS })
    .then((r) => r.data)
