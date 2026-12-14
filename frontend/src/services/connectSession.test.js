import { afterEach, describe, expect, it } from 'vitest'
import { clearToken, getRole, getWorkspace, saveToken, shortHost } from './authToken'

const later = Math.floor(Date.now() / 1000) + 3600
const HOST = 'https://dbc-42992df7-263b.cloud.databricks.com'

afterEach(() => clearToken())

describe('connected workspace session', () => {
  it('keeps the role and display info, and drops anything else', () => {
    saveToken({ token: 'signed.session', expires_at: later, role: 'user', host: HOST,
      user: 'me@example.com', warehouse: 'Starter', pat: 'dapiSECRET' })
    expect(getRole()).toBe('user')
    expect(getWorkspace()).toEqual({ host: HOST, user: 'me@example.com', warehouse: 'Starter' })
    expect(sessionStorage.getItem('dataflow.auth')).not.toContain('dapiSECRET')
  })

  it('has no workspace for an admin session', () => {
    saveToken({ token: 'signed.session', expires_at: later, role: 'admin' })
    expect(getWorkspace()).toBeNull()
  })

  it('shortens the host for the pill', () => {
    expect(shortHost(HOST)).toBe('dbc-42992df7-263b')
  })
})
