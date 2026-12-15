import { createElement as h, useEffect, useState } from 'react'
import { connectGitHub, disconnectGitHub, getGitHubStatus, pushToGitHub } from '../../services/githubService'

const BUTTON = 'rounded px-4 py-2 text-sm font-medium disabled:opacity-50'
const PRIMARY = `${BUTTON} bg-indigo-600 text-white hover:bg-indigo-700`
const SECONDARY = `${BUTTON} border border-gray-300 text-gray-700 hover:bg-gray-50`

function Field({ label, hint, ...props }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium text-gray-700">{label}</span>
      {h('input', { className: 'w-full rounded border border-gray-300 px-3 py-2 text-sm', ...props })}
      {hint && <span className="block text-xs text-gray-500">{hint}</span>}
    </label>
  )
}

export default function GitHubCard() {
  const [status, setStatus] = useState(null)
  const [repo, setRepo] = useState('')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  useEffect(() => {
    getGitHubStatus()
      .then(setStatus)
      .catch((e) => setError(e.message))
  }, [])

  const act = async (which, work) => {
    setBusy(which)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }
  const connect = () =>
    act('connect', async () => {
      setStatus(await connectGitHub(repo, token))
      setToken('') // never keep the token in the page
    })
  const disconnect = () =>
    act('disconnect', async () => {
      setStatus(await disconnectGitHub())
      setResult(null)
    })
  const push = () => act('push', async () => setResult(await pushToGitHub()))

  return (
    <section className="space-y-3 rounded-lg border bg-white p-4">
      <h2 className="text-lg font-semibold">Push to GitHub</h2>
      <p className="text-sm text-gray-600">
        Sends the same files as Download project to your repository, as one commit on the branch
        <code> dataflow-export</code>. DataFlow never writes to main: you review and merge on GitHub.
      </p>
      {status?.connected ? (
        <div className="space-y-3">
          <p className="text-sm">
            Connected to <strong>{status.repo}</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={push} disabled={Boolean(busy)} className={PRIMARY}>
              {busy === 'push' ? 'Pushing…' : 'Push project to GitHub'}
            </button>
            <button type="button" onClick={disconnect} disabled={Boolean(busy)} className={SECONDARY}>
              Disconnect
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Repository" placeholder="owner/name" value={repo} onChange={(e) => setRepo(e.target.value)} />
            <Field label="Fine-grained token" type="password" autoComplete="off" value={token}
              onChange={(e) => setToken(e.target.value)}
              hint="Only this repository, permission Contents: read and write, short expiry. Kept in a Databricks secret scope." />
          </div>
          <button type="button" onClick={connect} disabled={Boolean(busy) || !repo || !token} className={PRIMARY}>
            {busy === 'connect' ? 'Checking…' : 'Connect repository'}
          </button>
        </div>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {result && (
        <p className="text-sm text-green-700">
          Pushed {result.files} files to {result.branch}.{' '}
          {h('a', { href: result.compare_url, target: '_blank', rel: 'noreferrer', className: 'underline' },
            'Review and open a pull request')}
        </p>
      )}
    </section>
  )
}
