import apiClient from './apiClient'

// A sleeping Render free service can take about a minute to wake up
const WAKE_TIMEOUT = 90000

export async function getAuthStatus() {
  const { data } = await apiClient.get('/api/auth/status', { timeout: WAKE_TIMEOUT })
  return data
}

export async function login(password) {
  const { data } = await apiClient.post('/api/auth/login', { password }, { timeout: WAKE_TIMEOUT })
  return data
}
