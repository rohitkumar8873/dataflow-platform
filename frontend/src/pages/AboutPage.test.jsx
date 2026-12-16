import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import AboutPage from './AboutPage'
import { IN_SCOPE, FUTURE_SCOPE } from '../config/aboutContent'
import { clearToken, saveToken } from '../services/authToken'
import { CONTACT } from '../config/contact'

describe('AboutPage', () => {
  afterEach(() => clearToken())

  it('shows every section, with the setup steps, to the admin', () => {
    saveToken({ token: 't', expires_at: 2000000000, role: 'admin' })
    render(<AboutPage />)
    for (const name of ['How the app works', 'How to implement', 'In scope', 'Future scope', 'Prerequisites']) {
      expect(screen.getByText(name)).toBeInTheDocument()
    }
    expect(screen.getByText(IN_SCOPE[0])).toBeInTheDocument()
    expect(screen.getByText(FUTURE_SCOPE[0])).toBeInTheDocument()
    expect(screen.getByText(CONTACT.label)).toBeInTheDocument()
  })

  it('hides the setup steps from guests and connected workspaces', () => {
    for (const role of ['guest', 'user']) {
      saveToken({ token: 't', expires_at: 2000000000, role })
      const { unmount } = render(<AboutPage />)
      expect(screen.queryByText('How to implement')).not.toBeInTheDocument()
      expect(screen.getByText('Prerequisites')).toBeInTheDocument()
      unmount()
    }
  })

  it('hides the setup steps on the public page, even for the admin', () => {
    saveToken({ token: 't', expires_at: 2000000000, role: 'admin' })
    render(<AboutPage publicView />)
    expect(screen.queryByText('How to implement')).not.toBeInTheDocument()
  })
})
