import { Fragment, useEffect, useState } from 'react'
import LoginPage from '../../pages/LoginPage'
import ConnectWorkspace from './ConnectWorkspace'
import ConnectLink from '../ui/ConnectLink'
import { getSetupStatus } from '../../services/setupService'
import { getAuthStatus, loginAsGuest } from '../../services/authService'
import { getRole, getToken, getWorkspace, logout, LOGOUT_EVENT, saveToken, shortHost } from '../../services/authToken'

// Shows the app only after login (when the backend says login is required).
// Optional: guest mode (read-only) and "connect your own Databricks". The backend enforces both;
// this only shows the right screens and buttons.
function AuthGate({ children }) {
  const [state, setState] = useState('checking') // checking | open | login | connect | error
  const [required, setRequired] = useState(false)
  const [guestAllowed, setGuestAllowed] = useState(false)
  const [connectAllowed, setConnectAllowed] = useState(false)
  const [guestBusy, setGuestBusy] = useState(false)
  const [guestError, setGuestError] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [session, setSession] = useState(0) // bumped on logout: remounts the app so no old data stays on screen

  useEffect(() => {
    let active = true
    getAuthStatus()
      .then(({ auth_required, guest_allowed, connect_allowed }) => {
        if (!active) return
        setRequired(auth_required)
        setGuestAllowed(Boolean(guest_allowed))
        setConnectAllowed(Boolean(connect_allowed))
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

  // apiClient (on a 401), Log out, Disconnect and the guest "Log in" link all announce a logout
  useEffect(() => {
    const afterLogout = () => {
      setSession((n) => n + 1)
      setState(required ? 'login' : 'open') // with login off, go straight back to the server's workspace
    }
    window.addEventListener(LOGOUT_EVENT, afterLogout)
    return () => window.removeEventListener(LOGOUT_EVENT, afterLogout)
  }, [required])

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

  // A newly connected workspace usually isn't set up yet: open Settings, where the setup card is
  async function afterConnect() {
    try {
      const { ready } = await getSetupStatus()
      if (!ready && window.location.pathname !== '/settings') {
        window.location.assign('/settings') // full load: the app starts fresh on the new workspace
        return
      }
    } catch {
      // a failed status check must not block the app; each page shows its own errors
    }
    setState('open')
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
        <button type="button" onClick={retry}
          className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700">
          Try again
        </button>
      </div>
    )
  }

  if (state === 'connect') {
    return (
      <ConnectWorkspace
        onConnected={afterConnect}
        onBack={() => setState(required && !getToken() ? 'login' : 'open')}
      />
    )
  }

  if (state === 'login') {
    return (
      <>
        <LoginPage onSuccess={() => setState('open')} />
        <div className="fixed right-4 top-4 flex items-center gap-2">
          <ConnectLink className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-indigo-700 shadow-sm hover:bg-indigo-50" />
          <button type="button" onClick={() => window.location.assign('/guide')}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-indigo-700 shadow-sm hover:bg-indigo-50">
            How to use DataFlow
          </button>
          <button type="button" onClick={() => window.location.assign('/about-dataflow')}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-indigo-700 shadow-sm hover:bg-indigo-50">
            About DataFlow
          </button>
        </div>
        {(guestAllowed || connectAllowed) && (
          <div className="fixed bottom-8 left-1/2 flex w-max max-w-[90vw] -translate-x-1/2 flex-col items-center gap-2 text-center">
            <div className="flex flex-wrap justify-center gap-2">
              {guestAllowed && (
                <button type="button" onClick={enterAsGuest} disabled={guestBusy}
                  className="rounded-md border border-indigo-300 bg-white px-4 py-2 text-sm font-medium text-indigo-700 shadow-sm hover:bg-indigo-50 disabled:opacity-50">
                  {guestBusy ? 'Opening…' : 'Explore as guest (read-only)'}
                </button>
              )}
              {connectAllowed && (
                <button type="button" onClick={() => setState('connect')}
                  className="rounded-md border border-indigo-300 bg-white px-4 py-2 text-sm font-medium text-indigo-700 shadow-sm hover:bg-indigo-50">
                  Connect your own Databricks
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500">
              {guestAllowed && 'Guest: look around without a password. '}
              {connectAllowed && 'Own Databricks: run everything on your free workspace.'}
            </p>
            {guestError && <p className="text-xs text-red-600">{guestError}</p>}
          </div>
        )}
      </>
    )
  }

  const role = getRole()
  const isGuest = required && role === 'guest'
  const workspace = role === 'user' ? getWorkspace() : null

  return (
    <>
      <Fragment key={session}>{children}</Fragment>
      {isGuest && (
        <div className="fixed right-4 top-3 z-50 flex items-center gap-3 rounded-full border border-amber-300 bg-amber-50 px-4 py-1.5 text-xs text-amber-800 shadow-sm">
          <span>Guest mode: read-only</span>
          <button type="button" onClick={logout} className="font-medium underline">
            Log in
          </button>
        </div>
      )}
      {workspace && (
        <div title={`${workspace.user} · warehouse: ${workspace.warehouse}`}
          className="fixed right-4 top-3 z-50 flex items-center gap-3 rounded-full border border-indigo-300 bg-indigo-50 px-4 py-1.5 text-xs text-indigo-800 shadow-sm">
          <span>Your Databricks: {shortHost(workspace.host)}</span>
          <button type="button" onClick={logout} className="font-medium underline">
            Disconnect
          </button>
        </div>
      )}
      {required && !isGuest && !workspace && (
        <button type="button" onClick={logout}
          className="fixed bottom-4 right-4 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-600 shadow-sm hover:bg-slate-50">
          Log out
        </button>
      )}
      {!required && connectAllowed && !workspace && (
        <button type="button" onClick={() => setState('connect')}
          className="fixed bottom-4 right-4 rounded-md border border-indigo-300 bg-white px-3 py-1.5 text-xs text-indigo-700 shadow-sm hover:bg-indigo-50">
          Use my own Databricks
        </button>
      )}
    </>
  )
}

export default AuthGate
