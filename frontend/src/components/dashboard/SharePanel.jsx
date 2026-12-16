import { useEffect, useState } from 'react'
import { Check, Copy, Link2, X } from 'lucide-react'
import { createShare, listShares, revokeShare, shareUrl } from '../../services/dashboardService'

const DAYS = [1, 7, 30]
const when = (iso) =>
  iso ? new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''

// Read-only links for one saved dashboard: make one (shown once), list the ones that still work, revoke any.
export default function SharePanel({ name, onClose }) {
  const [links, setLinks] = useState(null)
  const [days, setDays] = useState(7)
  const [made, setMade] = useState(null) // the link just made: its token is shown only now
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    listShares(name)
      .then((rows) => active && setLinks(rows))
      .catch((e) => active && (setLinks([]), setError(e.message)))
    return () => {
      active = false
    }
  }, [name, reload])

  const make = async () => {
    setBusy(true)
    setError('')
    setCopied(false)
    try {
      setMade(await createShare(name, days))
      setReload((k) => k + 1)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl(made))
      setCopied(true)
    } catch {
      setError('Copy did not work here. Select the link and copy it by hand.')
    }
  }

  const revoke = async (id) => {
    setBusy(true)
    setError('')
    try {
      await revokeShare(name, id)
      if (made?.share_id === id) setMade(null)
      setReload((k) => k + 1)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
      setConfirm('')
    }
  }

  return (
    <section className="rounded-lg border border-indigo-200 bg-white p-4" aria-label="Share dashboard">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-medium text-slate-900"><Link2 className="h-4 w-4 text-indigo-600" /> Share "{name}"</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Anyone with the link can view this dashboard without logging in. They see the charts and their numbers
            only: no SQL, no other tables and no way to change anything. Each link ends on its own and can be revoked.
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close sharing" className="p-1 text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="share-days" className="text-slate-700">Link works for</label>
        <select id="share-days" className="rounded-lg border border-slate-300 px-2 py-1.5" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {DAYS.map((d) => <option key={d} value={d}>{d === 1 ? '1 day' : `${d} days`}</option>)}
        </select>
        <button type="button" disabled={busy} onClick={make} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
          {busy ? 'Working…' : 'Create link'}
        </button>
      </div>

      {made && (
        <div className="mt-3 rounded-lg bg-indigo-50 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <input readOnly aria-label="Share link" value={shareUrl(made)} onFocus={(e) => e.target.select()}
              className="min-w-0 flex-1 rounded border border-indigo-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-800" />
            <button type="button" onClick={copy} className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-indigo-700 hover:bg-indigo-100">
              {copied ? <><Check className="h-4 w-4" /> Copied</> : <><Copy className="h-4 w-4" /> Copy</>}
            </button>
          </div>
          <p className="mt-1 text-xs text-indigo-800">Copy it now: for safety the full link is shown only once. Lost it? Revoke it and make a new one.</p>
        </div>
      )}

      {error && <p className="mt-3 rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}

      <div className="mt-4">
        <p className="text-sm font-medium text-slate-700">Links that work now</p>
        {links === null && <p className="mt-1 text-sm text-slate-400">Loading…</p>}
        {links?.length === 0 && <p className="mt-1 text-sm text-slate-500">None. This dashboard is private.</p>}
        {links?.length > 0 && (
          <ul className="mt-1 divide-y divide-slate-100 text-sm">
            {links.map((l) => (
              <li key={l.share_id} className="flex flex-wrap items-center gap-3 py-1.5">
                <span className="font-mono text-xs text-slate-500">…{l.share_id.slice(-6)}</span>
                <span className="text-slate-600">made {when(l.created_at)}</span>
                <span className="text-slate-600">ends {when(l.expires_at)}</span>
                {confirm === l.share_id ? (
                  <span className="ml-auto flex items-center gap-2 text-red-800">
                    Stop this link working?
                    <button type="button" disabled={busy} onClick={() => revoke(l.share_id)} className="font-medium underline">Yes, revoke</button>
                    <button type="button" onClick={() => setConfirm('')} className="underline">Cancel</button>
                  </span>
                ) : (
                  <button type="button" onClick={() => setConfirm(l.share_id)} className="ml-auto text-red-700 hover:underline">Revoke</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
