import apiClient from './apiClient'

// AI-suggested configs: suggestions only, nothing is saved. The model can take a while on the free tier.
const AI_TIMEOUT = 120000

export async function suggestSilver(sourceName) {
  const { data } = await apiClient.post('/api/ai/suggest/silver', { source_name: sourceName }, { timeout: AI_TIMEOUT })
  return data
}

export async function suggestGold(sourceName) {
  const { data } = await apiClient.post('/api/ai/suggest/gold', { source_name: sourceName }, { timeout: AI_TIMEOUT })
  return data
}
