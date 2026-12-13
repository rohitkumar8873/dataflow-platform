import { useEffect, useState } from 'react'
import LoginPage from '../../pages/LoginPage'
import { getAuthStatus } from '../../services/authService'
import { getToken, logout, LOGOUT_EVENT } from '../../services/authToken'

// Shows the app only after login (when the backend says login is required)
function AuthGate({ children }) {
  const [state, setState] = useState('checking') // checking | open | login | error
  const [required, setRequired] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getAuthStatus()
      .then(({ auth_required }) => {
        if (!active) return
        setRequired(auth_required)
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

  // apiClient (on a 401) and the Log out button both announce a logout
  useEffect(() => {
    const showLogin = () => setState('login')
    window.addEventListener(LOGOUT_EVENT, showLogin)
    return () => window.removeEventListener(LOGOUT_EVENT, showLogin)
  }, [])

  function retry() {
    setState('checking')
    setAttempt((n) => n + 1)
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

  if (state === 'login') return <LoginPage onSuccess={() => setState('open')} />

  return (
    <>
      {children}
      {required && (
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