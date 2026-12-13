import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getAuthStatus, login } from '../../services/authService'
import { clearToken } from '../../services/authToken'
import AuthGate from './AuthGate'

vi.mock('../../services/authService', () => ({ getAuthStatus: vi.fn(), login: vi.fn() }))

afterEach(() => clearToken())

describe('AuthGate', () => {
  it('shows the app straight away when login is off', async () => {
    getAuthStatus.mockResolvedValue({ auth_required: false })
    render(<AuthGate><p>the app</p></AuthGate>)
    expect(await screen.findByText('the app')).toBeInTheDocument()
    expect(screen.queryByText('Log out')).not.toBeInTheDocument()
  })

  it('asks for the password, then shows the app', async () => {
    getAuthStatus.mockResolvedValue({ auth_required: true })
    login.mockResolvedValue({ token: 'abc.def', expires_at: Date.now() / 1000 + 3600 })
    render(<AuthGate><p>the app</p></AuthGate>)
    fireEvent.change(await screen.findByLabelText('Password'), { target: { value: 'secret' } })
    fireEvent.click(screen.getByText('Log in'))
    expect(await screen.findByText('the app')).toBeInTheDocument()
    expect(login).toHaveBeenCalledWith('secret')
    fireEvent.click(screen.getByText('Log out'))
    expect(await screen.findByLabelText('Password')).toBeInTheDocument()
  })

  it('shows the error from a wrong password', async () => {
    getAuthStatus.mockResolvedValue({ auth_required: true })
    login.mockRejectedValue(new Error('Wrong password.'))
    render(<AuthGate><p>the app</p></AuthGate>)
    fireEvent.change(await screen.findByLabelText('Password'), { target: { value: 'nope' } })
    fireEvent.click(screen.getByText('Log in'))
    expect(await screen.findByText('Wrong password.')).toBeInTheDocument()
  })
})