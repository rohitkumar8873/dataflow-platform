import { describe, expect, it } from 'vitest'
import { canSeeSetup } from './aboutAccess'

describe('canSeeSetup', () => {
  it('shows the setup steps to the admin and to a local run without login', () => {
    expect(canSeeSetup('admin')).toBe(true)
    expect(canSeeSetup(null)).toBe(true)
  })

  it('hides them from guests and connected workspaces', () => {
    expect(canSeeSetup('guest')).toBe(false)
    expect(canSeeSetup('user')).toBe(false)
  })
})
