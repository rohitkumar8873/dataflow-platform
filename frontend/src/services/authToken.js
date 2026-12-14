// The login token lives in sessionStorage: it is gone when the browser tab closes.
// It is NOT a Databricks credential. Admin: proves the password was typed. Guest: read-only mode.
// User: the visitor's own workspace, sealed (encrypted) by the backend inside the token; React can't read it.
// The role is only for showing the right buttons: the backend enforces what each role may do.
const STORAGE_KEY = 'dataflow.auth'
export const LOGOUT_EVENT = 'dataflow:logout'

// Only these fields are kept. Anything else passed in (never a Databricks token) is dropped.
export function saveToken({ token, expires_at, role, host, user, warehouse }) {
  const workspace = host ? { host, user: user || '', warehouse: warehouse || '' } : null
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ token, expiresAt: expires_at, role: role || 'admin', workspace }))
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

// 'admin' | 'guest' | 'user' | null (not logged in)
export function getRole(now = Date.now()) {
  const saved = readSaved(now)
  return saved ? saved.role || 'admin' : null
}

// Display info of a connected workspace: { host, user, warehouse }, or null
export function getWorkspace(now = Date.now()) {
  return readSaved(now)?.workspace ?? null
}

// https://dbc-1234abcd-5678.cloud.databricks.com -> dbc-1234abcd-5678
export function shortHost(host = '') {
  return host.replace(/^https?:\/\//, '').split('.')[0]
}

export function clearToken() {
  sessionStorage.removeItem(STORAGE_KEY)
}

// Clears the token and tells the app (AuthGate) to show the login screen
export function logout() {
  clearToken()
  window.dispatchEvent(new Event(LOGOUT_EVENT))
}
