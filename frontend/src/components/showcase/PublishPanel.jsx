import { createElement as h, useEffect, useState } from 'react'
import { TextField } from '../ui/FormControls'
import { connectVercel, deploySite, disconnectVercel, downloadSiteZip, getVercelStatus } from '../../services/showcaseService'

const field = 'w-full rounded border border-slate-300 px-3 py-2 text-sm'
const button = 'rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50'

// Publish: a zip to host anywhere, or one click to the user's own Vercel account.
// The token goes to the backend once and is kept in the Databricks secret scope; this page never sees it again.
export default function PublishPanel({ readOnly, dirty }) {
  const [status, setStatus] = useState(null)
  const [token, setToken] = useState('')
  const [project, setProject] = useState('')
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (readOnly) return undefined
    let active = true
    getVercelStatus()
      .then((s) => {
        if (!active) return
        setStatus(s)
        setProject(s.project || '')
      })
      .catch((e) => active && setError(e.message))
    return () => {
      active = false
    }
  }, [readOnly])

  async function act(kind, work) {
    setBusy(kind)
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
      const out = await connectVercel(token.trim(), project.trim())
      setToken('')
      setStatus({ ...status, connected: true, project: out.project })
      setProject(out.project)
    })
  const disconnect = () => act('disconnect', async () => setStatus(await disconnectVercel()))
  const deploy = () =>
    act('deploy', async () => {
      const out = await deploySite(project.trim())
      setResult(out)
      setStatus((s) => ({ ...s, last_url: out.url, project: project.trim().toLowerCase() }))
    })
  const url = result?.url || status?.last_url

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={button} disabled={Boolean(busy)} onClick={() => act('zip', downloadSiteZip)}>
          {busy === 'zip' ? 'Building…' : 'Download site (zip)'}
        </button>
        <span className="text-xs text-slate-500">
          index.html and the images. Open it locally, or host the folder on Vercel, Netlify or GitHub Pages for free.
        </span>
      </div>

      {!readOnly && status && (
        <div className="space-y-3 rounded-lg border border-slate-200 p-4">
          <h3 className="font-semibold">Deploy to your Vercel account</h3>
          <p className="text-xs text-slate-600">
            Vercel&apos;s Hobby plan is free for personal, non-commercial projects, and its limits can change. Create a token in
            Vercel under Account Settings → Tokens. DataFlow keeps it in your Databricks secret scope and never shows it again.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="block text-sm font-medium" htmlFor="sc-vercel-project">Vercel project name</label>
              <TextField id="sc-vercel-project" className={field} placeholder="e.g. retail-analytics-showcase" maxLength={100}
                value={project} onChange={(e) => setProject(e.target.value)} />
              <p className="mt-1 text-xs text-slate-500">Lowercase letters, numbers and -. The site goes to name.vercel.app if it is free.</p>
            </div>
            {!status.connected && (
              <div>
                <label className="block text-sm font-medium" htmlFor="sc-vercel-token">Vercel token</label>
                {h('input', { id: 'sc-vercel-token', type: 'password', autoComplete: 'off', className: field,
                  value: token, onChange: (e) => setToken(e.target.value) })}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {status.connected ? (
              <>
                <button type="button" disabled={!project.trim() || Boolean(busy)} onClick={deploy}
                  className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
                  {busy === 'deploy' ? 'Deploying… (up to a minute)' : 'Deploy to Vercel'}
                </button>
                <button type="button" className={button} disabled={Boolean(busy)} onClick={disconnect}>
                  Remove token
                </button>
                {dirty && <span className="text-xs text-amber-700">You have unsaved changes: save first, deploy uses the saved texts.</span>}
              </>
            ) : (
              <button type="button" className={button} disabled={!token.trim() || !project.trim() || Boolean(busy)} onClick={connect}>
                {busy === 'connect' ? 'Checking…' : 'Save token'}
              </button>
            )}
          </div>
          {url && (
            <p className="text-sm text-emerald-800">
              Live at{' '}
              {h('a', { href: url, target: '_blank', rel: 'noreferrer', className: 'font-medium underline' }, url)}
              {result?.note ? ` ${result.note}` : ''}
            </p>
          )}
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  )
}
