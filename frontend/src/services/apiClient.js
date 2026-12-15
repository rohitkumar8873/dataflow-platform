import axios from 'axios'
import { clearToken, getToken, LOGOUT_EVENT } from './authToken'
import { getCatalog } from './catalogChoice'

// One configured Axios instance for the whole app
const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000',
  timeout: 10000, // 10 seconds
  headers: { 'Content-Type': 'application/json' },
})

// Attach the login token (if there is one) to every request
apiClient.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  const catalog = getCatalog()
  if (catalog) config.headers['X-DataFlow-Catalog'] = catalog
  return config
})

// Turn every failure into a clear, human-readable Error
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    // Token missing or expired: go back to the login screen (but not for a wrong password)
    if (error.response?.status === 401 && !error.config?.url?.includes('/api/auth/')) {
      clearToken()
      window.dispatchEvent(new Event(LOGOUT_EVENT))
    }

    const detail = error.response?.data?.detail
    let message
    if (Array.isArray(detail)) {
      message = detail.map((d) => d.msg).join('; ') // FastAPI 422 validation errors
    } else if (detail) {
      message = detail // our {"detail": "..."} errors
    } else if (error.code === 'ECONNABORTED') {
      message = 'The request timed out.'
    } else if (error.response) {
      message = `Request failed with status ${error.response.status}.`
    } else {
      message = 'Cannot reach the backend. It may be starting up; try again in a minute.'
    }
    return Promise.reject(new Error(message))
  },
)

export default apiClient