import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { suggestCheckFix } from '../../services/aiSuggestService'
import { saveSilverConfig } from '../../services/silverService'

// A column rule as "cast: bigint, trim: true" (its name is already shown); a derived column as its expression
const show = (value) => {
  if (value === null || value === undefined) return 'none'
  if (typeof value === 'string') return value
  const parts = Object.entries(value).filter(([k]) => k !== 'name').map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
  return parts.length ? parts.join(', ') : 'no rule'
}

function Change({ change }) {
  return (
    <li className="text-sm">
      <span className="font-medium text-slate-800">{change.kind === 'derived' ? 'New column' : 'Column rule'} {change.name}:</span>{' '}
      <code className="text-slate-500 line-through [overflow-wrap:anywhere]">{show(change.before)}</code>{' → '}
      <code className="text-emerald-700 [overflow-wrap:anywhere]">{show(change.after)}</code>
    </li>
  )
}

// Asks the AI why a Silver check fails and how to fix it. The fix is dry-run on the real table first,
// and saved (with the normal Silver save) only when the user clicks Apply.
export default function CheckFixPanel({ source, check }) {
  const [busy, setBusy] = useState('')
  const [fix, setFix] = useState(null)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  const run = (kind, work) => async () => {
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
  const ask = run('ask', async () => {
    setFix(null)
    setSaved(false)
    setFix(await suggestCheckFix(source, check))
  })
  const apply = run('apply', async () => {
    await saveSilverConfig(source, fix.config)
    setSaved(true)
  })

  const better = fix && fix.verdict === 'fix'
  return (
    <div className="mt-3 space-y-3 rounded-lg border border-indigo-100 bg-indigo-50/50 p-3" aria-label="AI fix">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={ask} disabled={Boolean(busy)}
          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
          <Sparkles size={16} aria-hidden="true" />
          {busy === 'ask' ? 'Looking at the failing rows…' : fix ? 'Ask again' : 'Suggest a fix with AI'}
        </button>
        <span className="text-xs text-slate-500">
          The AI sees the check, the column types and a few failing rows. Its fix is tried on the real table first; nothing changes until you apply it.
        </span>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {fix && (
        <div className="space-y-3 text-sm">
          <p className="text-slate-800">{fix.explanation}</p>
          {fix.verdict === 'data_is_bad' ? (
            <p className="rounded bg-amber-50 p-2 text-amber-800">
              The AI thinks the check is right and the data itself is bad, so it suggests no change. Fix it at the source, or set the
              action to drop or quarantine on the Silver page.
            </p>
          ) : (
            <>
              <table className="w-full text-left">
                <thead>
                  <tr className="text-xs text-slate-500">
                    <th className="py-1 pr-2 font-medium" />
                    <th className="py-1 pr-2 font-medium">Condition</th>
                    <th className="py-1 pr-2 font-medium">Action</th>
                    <th className="py-1 text-right font-medium">Failing rows (dry run)</th>
                  </tr>
                </thead>
                <tbody>
                  {['before', 'after'].map((k) => (
                    <tr key={k} className="border-t border-indigo-100">
                      <td className="py-1 pr-2 font-medium text-slate-600">{k === 'before' ? 'Now' : 'With the fix'}</td>
                      <td className="py-1 pr-2"><code className="[overflow-wrap:anywhere]">{fix[k].condition}</code></td>
                      <td className="py-1 pr-2">{fix[k].action}</td>
                      <td className="py-1 text-right tabular-nums">{fix[k].failing_rows ?? '–'} of {fix.rows_checked}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {fix.changes.length > 0 && <ul className="space-y-1">{fix.changes.map((c) => <Change key={`${c.kind}-${c.name}`} change={c} />)}</ul>}
              {saved ? (
                <p className="text-emerald-700">
                  Saved to the Silver rules for {source}. It takes effect on the next pipeline run (Bronze page or Pipeline Monitoring).
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" onClick={apply} disabled={Boolean(busy) || !better}
                    className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
                    {busy === 'apply' ? 'Saving…' : 'Apply fix'}
                  </button>
                  <span className="text-xs text-slate-500">Saves the Silver rules for {source} with this change. Your other rules stay as they are.</span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
