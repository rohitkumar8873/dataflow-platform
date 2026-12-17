import apiClient from './apiClient'

// The showcase website: texts, images, preview, zip and Vercel deploy. The Vercel token is sent once to the
// backend, which keeps it in the Databricks secret scope; it is never read back.
const SLOW = { timeout: 120000 }

export const getShowcase = () => apiClient.get('/api/showcase', SLOW).then((r) => r.data)

export const saveShowcase = (sections, errors) =>
  apiClient.put('/api/showcase', { sections, errors }, SLOW).then((r) => r.data)

export const getDrafts = () => apiClient.get('/api/showcase/drafts', SLOW).then((r) => r.data)

export const getPreview = () => apiClient.get('/api/showcase/preview', SLOW).then((r) => r.data.html)

// autoKey ('pipeline' or 'dashboard:<name>') marks a picture captured from the app: it replaces the old capture
export function uploadImage(file, kind, caption, autoKey = '') {
  const body = new FormData()
  body.append('file', file)
  body.append('kind', kind)
  body.append('caption', caption)
  if (autoKey) body.append('auto_key', autoKey)
  // multipart with the browser's boundary (never send FormData as JSON)
  return apiClient
    .post('/api/showcase/images', body, { ...SLOW, headers: { 'Content-Type': 'multipart/form-data' } })
    .then((r) => r.data)
}

export const deleteImage = (id) => apiClient.delete(`/api/showcase/images/${encodeURIComponent(id)}`).then((r) => r.data)

export const getVercelStatus = () => apiClient.get('/api/showcase/vercel').then((r) => r.data)

export const connectVercel = (token, project) =>
  apiClient.post('/api/showcase/vercel', { token, project }, SLOW).then((r) => r.data)

export const disconnectVercel = () => apiClient.delete('/api/showcase/vercel').then((r) => r.data)

export const deploySite = (project) =>
  apiClient.post('/api/showcase/deploy', { project }, { timeout: 240000 }).then((r) => r.data)

// The site as a zip (index.html + img/), to host anywhere without Vercel
export async function downloadSiteZip() {
  const response = await apiClient.get('/api/showcase/zip', { responseType: 'blob', timeout: 120000 })
  const match = /filename="([^"]+)"/.exec(response.headers?.['content-disposition'] || '')
  const url = URL.createObjectURL(response.data)
  const link = document.createElement('a')
  link.href = url
  link.download = match ? match[1] : 'project-showcase.zip'
  link.click()
  URL.revokeObjectURL(url)
}

// "Ask the data" box on the site: settings only; its key stays on the backend and goes only into the built site
export const getAskSettings = () => apiClient.get('/api/showcase/ask', SLOW).then((r) => r.data)
export const saveAskSettings = (tables, dailyLimit) =>
  apiClient.put('/api/showcase/ask', { tables, daily_limit: dailyLimit }, SLOW).then((r) => r.data)
export const rotateAskKey = () => apiClient.post('/api/showcase/ask/rotate', {}, SLOW).then((r) => r.data)
export const turnOffAsk = () => apiClient.delete('/api/showcase/ask', SLOW).then((r) => r.data)

// Live dashboards on the site: settings only; the site's live key stays on the backend and goes only into the built site
export const getLiveSettings = () => apiClient.get('/api/showcase/live', SLOW).then((r) => r.data)
export const saveLiveSettings = (dashboards, refreshMinutes) =>
  apiClient.put('/api/showcase/live', { dashboards, refresh_minutes: refreshMinutes }, SLOW).then((r) => r.data)
export const rotateLiveKey = () => apiClient.post('/api/showcase/live/rotate', {}, SLOW).then((r) => r.data)
export const turnOffLive = () => apiClient.delete('/api/showcase/live', SLOW).then((r) => r.data)
