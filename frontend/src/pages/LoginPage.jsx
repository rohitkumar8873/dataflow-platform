import { createElement, useState } from 'react'
import { login } from '../services/authService'
import { saveToken } from '../services/authToken'

function LoginPage({ onSuccess }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    if (!password || busy) return
    setBusy(true)
    setError('')
    try {
      saveToken(await login(password))
      onSuccess()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  // Written with createElement so the input tag survives being pasted through chat
  const passwordBox = createElement('input', {
    type: 'password',
    value: password,
    autoFocus: true,
    autoComplete: 'current-password',
    placeholder: 'Password',
    'aria-label': 'Password',
    onChange: (event) => setPassword(event.target.value),
    onKeyDown: (event) => {
      if (event.key === 'Enter') submit()
    },
    className:
      'w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500',
  })

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-semibold text-slate-900">DataFlow</h1>
        <p className="mt-1 text-sm text-slate-500">Enter the password to continue.</p>
        <div className="mt-4">{passwordBox}</div>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        <button
          type="button"
          onClick={submit}
          disabled={!password || busy}
          className="mt-4 w-full rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </div>
    </div>
  )
}

export default LoginPage