import { useEffect, useState } from 'react'
import LoginPage from '../../pages/LoginPage'
import { getAuthStatus, loginAsGuest } from '../../services/authService'
import { getRole, getToken, logout, LOGOUT_EVENT, saveToken } from '../../services/authToken'

// Shows the app only after login (when the backend says login is required).
// Optional guest mode: read-only, enforced by the backend; this only shows the right buttons.
function AuthGate({ children }) {
  const [state, setState] = useState('checking') // checking | open | login | error
  const [required, setRequired] = useState(false)
  const [guestAllowed, setGuestAllowed] = useState(false)
  const [guestBusy, setGuestBusy] = useState(false)
  const [guestError, setGuestError] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getAuthStatus()
      .then(({ auth_required, guest_allowed }) => {
        if (!active) return
        setRequired(auth_required)
        setGuestAllowed(Boolean(guest_allowed))
        setState(!auth_required || getToken() ? 'open' : 'login')
      })
      .catch((err) => {
        if (!active) return
        setError(err.message)
        setState('error')
      })
    return () => {
      active = false
    }
  }, [attempt])

  // apiClient (on a 401), the Log out button and the guest "Log in" link all announce a logout
  useEffect(() => {
    const showLogin = () => setState('login')
    window.addEventListener(LOGOUT_EVENT, showLogin)
    return () => window.removeEventListener(LOGOUT_EVENT, showLogin)
  }, [])

  function retry() {
    setState('checking')
    setAttempt((n) => n + 1)
  }

  async function enterAsGuest() {
    setGuestBusy(true)
    setGuestError('')
    try {
      saveToken(await loginAsGuest())
      setState('open')
    } catch (err) {
      setGuestError(err.message)
    } finally {
      setGuestBusy(false)
    }
  }

  if (state === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center p-4 text-center text-sm text-slate-500">
        Connecting to the server… On the free plan a sleeping server can take about a minute to wake up.
      </div>
    )
  }

  if (state === 'error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-4 text-center">
        <p className="text-sm text-red-600">{error}</p>
        <button
          type="button"
          onClick={retry}
          className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Try again
        </button>
      </div>
    )
  }

  if (state === 'login') {
    return (
      <>
        <LoginPage onSuccess={() => setState('open')} />
        {guestAllowed && (
          <div className="fixed bottom-8 left-1/2 flex w-max max-w-[90vw] -translate-x-1/2 flex-col items-center gap-2 text-center">
            <button
              type="button"
              onClick={enterAsGuest}
              disabled={guestBusy}
              className="rounded-md border border-indigo-300 bg-white px-4 py-2 text-sm font-medium text-indigo-700 shadow-sm hover:bg-indigo-50 disabled:opacity-50"
            >
              {guestBusy ? 'Opening…' : 'Explore as guest (read-only)'}
            </button>
            <p className="text-xs text-slate-500">
              No password needed. You can look around, but not run, save, upload or ask the AI.
            </p>
            {guestError && <p className="text-xs text-red-600">{guestError}</p>}
          </div>
        )}
      </>
    )
  }

  const isGuest = required && getRole() === 'guest'

  return (
    <>
      {children}
      {isGuest && (
        <div className="fixed right-4 top-3 z-50 flex items-center gap-3 rounded-full border border-amber-300 bg-amber-50 px-4 py-1.5 text-xs text-amber-800 shadow-sm">
          <span>Guest mode: read-only</span>
          <button type="button" onClick={logout} className="font-medium underline">
            Log in
          </button>
        </div>
      )}
      {required && !isGuest && (
        <button
          type="button"
          onClick={logout}
          className="fixed bottom-4 right-4 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-600 shadow-sm hover:bg-slate-50"
        >
          Log out
        </button>
      )}
    </>
  )
}

export default AuthGate
