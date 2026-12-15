import apiClient from './apiClient'

// Catalogs a user can pick (system and sample catalogs left out). Guests can't list catalogs: this rejects.
export async function fetchCatalogNames() {
  const { data } = await apiClient.get('/api/databricks/catalogs', { timeout: 60000 })
  return data
    .filter((c) => !String(c.type || '').includes('SYSTEM') && c.name !== 'samples')
    .map((c) => c.name)
}
