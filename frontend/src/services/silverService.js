import apiClient from './apiClient'

// Preview and save run real queries on the SQL warehouse, which can be slow on a cold start
const SLOW = { timeout: 120000 }
const enc = encodeURIComponent

export const listSilverConfigs = () => apiClient.get('/api/silver/sources', SLOW).then((r) => r.data)

export const getSilverSource = (sourceName) =>
  apiClient.get(`/api/silver/sources/${enc(sourceName)}`, SLOW).then((r) => r.data)

export const previewSilver = (sourceName, config) =>
  apiClient.post(`/api/silver/sources/${enc(sourceName)}/preview`, config, SLOW).then((r) => r.data)

export const saveSilverConfig = (sourceName, config) =>
  apiClient.put(`/api/silver/sources/${enc(sourceName)}`, config, SLOW).then((r) => r.data)

export const getSilverOptions = () => apiClient.get('/api/silver/options').then((r) => r.data)