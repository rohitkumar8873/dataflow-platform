// The login token lives in sessionStorage: it is gone when the browser tab closes.
// It is NOT a Databricks credential; it only proves the password was typed.
const STORAGE_KEY = 'dataflow.auth'
export const LOGOUT_EVENT = 'dataflow:logout'

export function saveToken({ token, expires_at }) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ token, expiresAt: expires_at }))
}

export function getToken(now = Date.now()) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY))
    if (saved?.token && saved.expiresAt * 1000 > now) return saved.token
  } catch {
    // a broken stored value counts as logged out
  }
  return null
}

export function clearToken() {
  sessionStorage.removeItem(STORAGE_KEY)
}

// Clears the token and tells the app (AuthGate) to show the login screen
export function logout() {
  clearToken()
  window.dispatchEvent(new Event(LOGOUT_EVENT))
}