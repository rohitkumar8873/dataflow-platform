import apiClient from './apiClient'

// Reading five metadata tables can take a while when the SQL warehouse is waking up
const SLOW = { timeout: 120000 }

export const getLineage = () => apiClient.get('/api/lineage', SLOW).then((r) => r.data)

export const getTableStats = (layer, name) =>
  apiClient
    .get(`/api/lineage/tables/${encodeURIComponent(layer)}/${encodeURIComponent(name)}`, SLOW)
    .then((r) => r.data)
