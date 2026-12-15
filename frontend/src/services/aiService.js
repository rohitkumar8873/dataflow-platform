import apiClient from './apiClient'

// The model + a cold warehouse can take a while, so allow up to 2 minutes
const SLOW = { timeout: 120000 }

export const getAiInfo = () => apiClient.get('/api/ai/info', SLOW).then((r) => r.data)

export const askQuestion = (question, table) => apiClient.post('/api/ai/ask', { question, table: table || null }, SLOW).then((r) => r.data)