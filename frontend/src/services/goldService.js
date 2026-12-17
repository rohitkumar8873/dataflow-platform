import apiClient from './apiClient'

// Gold queries run on the SQL warehouse, which can be slow to wake up
const SLOW = { timeout: 120000 }
const SAVE = { timeout: 300000 }

export const getGoldOptions = () => apiClient.get('/api/gold/options').then((r) => r.data)

// Silver tables of this project's catalog, or of another catalog you can read (cross-catalog Gold)
export const getSilverTables = (catalog = '') =>
  apiClient.get('/api/gold/silver-tables', { ...SLOW, params: catalog ? { catalog } : {} }).then((r) => r.data)

export const listGoldTables = () => apiClient.get('/api/gold/tables', SLOW).then((r) => r.data)

export const previewGold = (config) => apiClient.post('/api/gold/preview', config, SLOW).then((r) => r.data)

export const saveGoldTable = (name, config) =>
  apiClient.put(`/api/gold/tables/${encodeURIComponent(name)}`, config, SAVE).then((r) => r.data)
// Deleting a Gold table definition: check first (changes nothing), then delete with the name typed again
export const getGoldDeleteCheck = (name) =>
  apiClient.get(`/api/gold/tables/${encodeURIComponent(name)}/delete-check`, SLOW).then((r) => r.data)

export const deleteGoldTable = (name, confirm) =>
  apiClient.post(`/api/gold/tables/${encodeURIComponent(name)}/delete`, { confirm }, SLOW).then((r) => r.data)
