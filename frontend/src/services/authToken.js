// The login token lives in sessionStorage: it is gone when the browser tab closes.
// It is NOT a Databricks credential; it only proves the password was typed (admin) or guest mode was chosen.
// The role is only for showing the right buttons: the backend enforces what a guest may do.
const STORAGE_KEY = 'dataflow.auth'
export const LOGOUT_EVENT = 'dataflow:logout'

export function saveToken({ token, expires_at, role }) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ token, expiresAt: expires_at, role: role || 'admin' }))
}

function readSaved(now) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY))
    if (saved?.token && saved.expiresAt * 1000 > now) return saved
  } catch {
    // a broken stored value counts as logged out
  }
  return null
}

export function getToken(now = Date.now()) {
  return readSaved(now)?.token ?? null
}

// 'admin' | 'guest' | null (not logged in)
export function getRole(now = Date.now()) {
  const saved = readSaved(now)
  return saved ? saved.role || 'admin' : null
}

export function clearToken() {
  sessionStorage.removeItem(STORAGE_KEY)
}

// Clears the token and tells the app (AuthGate) to show the login screen
export function logout() {
  clearToken()
  window.dispatchEvent(new Event(LOGOUT_EVENT))
}
