import apiClient from './apiClient'

const enc = encodeURIComponent

export const getDatabricksStatus = () => apiClient.get('/api/databricks/status').then((r) => r.data)

export const listCatalogs = () => apiClient.get('/api/databricks/catalogs').then((r) => r.data)

export const createCatalog = (payload) => apiClient.post('/api/databricks/catalogs', payload, { timeout: 300000 }).then((r) => r.data)

export const listSchemas = (catalog) =>
  apiClient.get(`/api/databricks/catalogs/${enc(catalog)}/schemas`).then((r) => r.data)

export const createSchema = (catalog, payload) =>
  apiClient.post(`/api/databricks/catalogs/${enc(catalog)}/schemas`, payload).then((r) => r.data)

export const listVolumes = (catalog, schema) =>
  apiClient.get(`/api/databricks/catalogs/${enc(catalog)}/schemas/${enc(schema)}/volumes`).then((r) => r.data)