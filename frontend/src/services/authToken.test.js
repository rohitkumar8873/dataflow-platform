import { afterEach, describe, expect, it } from 'vitest'
import { clearToken, getToken, logout, LOGOUT_EVENT, saveToken } from './authToken'

const NOW = 1_800_000_000_000 // a fixed "now" in milliseconds
const inOneHour = NOW / 1000 + 3600 // expires_at comes from the backend in seconds

afterEach(() => clearToken())

describe('authToken', () => {
  it('returns nothing when no one has logged in', () => {
    expect(getToken(NOW)).toBeNull()
  })

  it('returns the saved token before it expires', () => {
    saveToken({ token: 'abc.def', expires_at: inOneHour })
    expect(getToken(NOW)).toBe('abc.def')
  })

  it('ignores an expired token', () => {
    saveToken({ token: 'abc.def', expires_at: inOneHour })
    expect(getToken(NOW + 2 * 3600 * 1000)).toBeNull()
  })

  it('treats a broken stored value as logged out', () => {
    sessionStorage.setItem('dataflow.auth', '{not json')
    expect(getToken(NOW)).toBeNull()
  })

  it('logout clears the token and announces it', () => {
    saveToken({ token: 'abc.def', expires_at: inOneHour })
    let heard = false
    window.addEventListener(LOGOUT_EVENT, () => { heard = true }, { once: true })
    logout()
    expect(getToken(NOW)).toBeNull()
    expect(heard).toBe(true)
  })
})