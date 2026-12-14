import { afterEach, describe, expect, it } from 'vitest'
import { clearToken, getRole, getToken, saveToken } from './authToken'

describe('getRole', () => {
  afterEach(() => clearToken())

  it('returns guest for a guest token', () => {
    saveToken({ token: 't', expires_at: 2000000000, role: 'guest' })
    expect(getRole(0)).toBe('guest')
  })

  it('counts a token saved without a role as admin', () => {
    saveToken({ token: 't', expires_at: 2000000000 })
    expect(getRole(0)).toBe('admin')
  })

  it('returns null once the token has expired', () => {
    saveToken({ token: 't', expires_at: 1, role: 'guest' })
    expect(getRole(5000)).toBeNull()
    expect(getToken(5000)).toBeNull()
  })
})
