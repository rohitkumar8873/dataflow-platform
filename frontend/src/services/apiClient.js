import axios from 'axios'

// One configured Axios instance for the whole app
const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000',
  timeout: 10000, // 10 seconds
  headers: { 'Content-Type': 'application/json' },
})

// Turn every failure into a clear, human-readable Error
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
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
      message = 'Cannot reach the backend. Is FastAPI running on port 8000?'
    }
    return Promise.reject(new Error(message))
  },
)

export default apiClient