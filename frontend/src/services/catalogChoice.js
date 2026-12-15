import { getWorkspace } from './authToken'

// Which catalog DataFlow works in, remembered per workspace in this browser ('' = the server's default).
// Sent as X-DataFlow-Catalog on every request; the backend validates it and ignores it for guests.
const PREFIX = 'dataflow.catalog'

function storageKey() {
  return `${PREFIX}:${getWorkspace()?.host || 'server'}`
}

export function getCatalog() {
  return localStorage.getItem(storageKey()) || ''
}

export function setCatalog(name) {
  if (name) localStorage.setItem(storageKey(), name)
  else localStorage.removeItem(storageKey())
}
