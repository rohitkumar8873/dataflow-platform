import { afterEach, describe, expect, it } from 'vitest'
import { getCatalog, setCatalog } from './catalogChoice'
import { clearToken, saveToken } from './authToken'

afterEach(() => {
  localStorage.clear()
  clearToken()
})

describe('catalog choice', () => {
  it('is empty (default) until chosen, and can be reset', () => {
    expect(getCatalog()).toBe('')
    setCatalog('rohit')
    expect(getCatalog()).toBe('rohit')
    setCatalog('')
    expect(getCatalog()).toBe('')
  })

  it('is remembered per workspace', () => {
    setCatalog('rohit') // server workspace
    saveToken({ token: 't.s', expires_at: Math.floor(Date.now() / 1000) + 3600, role: 'user',
      host: 'https://dbc-other.cloud.databricks.com' })
    expect(getCatalog()).toBe('') // another workspace starts on the default
  })
})
