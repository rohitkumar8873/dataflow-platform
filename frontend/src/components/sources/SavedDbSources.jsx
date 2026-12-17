import { createElement as h, useState } from 'react'
import { CalendarClock, RefreshCw } from 'lucide-react'
import Card from '../ui/Card'
import { useAsyncData } from '../../hooks/useAsyncData'
import {
  listSavedDbSources, pullDbSource, removeDbSource, resetDbWatermark, updateDbSource,
} from '../../services/dbSourceService'
import { REFRESH_HOURS, engineLabel as label } from '../../utils/dbEngines'
import PullResult from './PullResult'

const SMALL = 'rounded border px-2 py-1 text-xs font-medium disabled:opacity-50'
const when = (value) => String(value).replace('T', ' ').slice(0, 16)

function SavedRow({ item, canEdit, onChanged }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const name = item.source_name
  const table = item.schema_name ? `${item.schema_name}.${item.table_name}` : item.table_name

  const act = (kind, work) => async () => {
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
  const change = (changes) => act('update', async () => {
    await updateDbSource(name, changes)
    onChanged()
  })
  const pull = act('pull', async () => {
    setResult(null)
    setResult(await pullDbSource(name, true))
    onChanged()
  })
  const reset = act('reset', async () => {
    await resetDbWatermark(name)
    onChanged()
  })
  const remove = act('remove', async () => {
    await removeDbSource(name)
    setConfirming(false)
    onChanged()
  })

  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 text-sm">
          <p className="font-medium text-gray-900">{name}</p>
          <p className="text-xs text-gray-500 [overflow-wrap:anywhere]">
            {label(item.engine)} · {item.host}/{item.database_name} · <code>{table}</code>
          </p>
          <p className="text-xs text-gray-500">
            {item.incremental_column
              ? <>New rows by <code>{item.incremental_column}</code>, last value {item.watermark ?? 'none yet'}</>
              : 'A full copy every pull'}
            {' · '}
            {item.last_pulled_at
              ? `last pull ${when(item.last_pulled_at)}, ${item.last_status === 'error' ? 'failed' : `${item.last_rows ?? 0} rows`}`
              : 'not pulled yet'}
          </p>
          {item.last_status === 'error' && item.last_error && (
            <p className="text-xs text-red-600 [overflow-wrap:anywhere]">{item.last_error}</p>
          )}
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1 text-xs text-gray-700">
              {h('input', { type: 'checkbox', checked: item.on_schedule, disabled: Boolean(busy),
                onChange: change({ on_schedule: !item.on_schedule }), 'aria-label': `Pull ${name} on schedule` })}
              On schedule
            </label>
            <select value={item.refresh_hours} disabled={Boolean(busy)} aria-label={`Refresh ${name}`}
              onChange={(e) => change({ refresh_hours: Number(e.target.value) })()}
              className="rounded border border-gray-300 px-1 py-1 text-xs">
              {REFRESH_HOURS.map((n) => <option key={n} value={n}>every {n}h</option>)}
            </select>
            <button type="button" onClick={pull} disabled={Boolean(busy)}
              className={`${SMALL} border-indigo-300 text-indigo-700 hover:bg-indigo-50`}>
              {busy === 'pull' ? 'Pulling…' : 'Pull now'}
            </button>
            {item.incremental_column && (
              <button type="button" onClick={reset} disabled={Boolean(busy)}
                className={`${SMALL} border-gray-300 text-gray-700 hover:bg-gray-50`}>
                Reset watermark
              </button>
            )}
            {confirming ? (
              <>
                <button type="button" onClick={remove} disabled={Boolean(busy)}
                  className={`${SMALL} border-red-300 bg-red-600 text-white hover:bg-red-700`}>
                  {busy === 'remove' ? 'Removing…' : 'Yes, remove'}
                </button>
                <button type="button" onClick={() => setConfirming(false)} className={`${SMALL} border-gray-300 text-gray-700`}>
                  Cancel
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} disabled={Boolean(busy)}
                className={`${SMALL} border-red-200 text-red-700 hover:bg-red-50`}>
                Remove
              </button>
            )}
          </div>
        )}
      </div>
      {confirming && (
        <p className="text-xs text-gray-600">
          Remove stops pulling {name} and deletes its saved login. Its landed files and tables stay; use Delete source for those.
        </p>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      {result && <PullResult result={result} />}
    </li>
  )
}

export default function SavedDbSources({ version = 0, canEdit = true, onRefreshed }) {
  const { data, error, loading, reload } = useAsyncData(listSavedDbSources, [version])
  const changed = () => {
    reload()
    onRefreshed?.()
  }
  const scheduled = (data || []).filter((s) => s.on_schedule).length
  return (
    <Card
      title="Database sources"
      action={
        <button onClick={reload} className="inline-flex items-center gap-1 rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-gray-50">
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      }
    >
      <p className="text-sm text-gray-600">
        <CalendarClock className="mr-1 inline h-4 w-4" aria-hidden="true" />
        Sources marked On schedule are pulled by the hourly Database pulls workflow once their refresh time has
        passed{data ? ` (${scheduled} of ${data.length})` : ''}; the pipeline then runs once for all of them.
      </p>
      {loading && <p className="text-sm text-gray-500">Loading…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {data && data.length === 0 && (
        <p className="text-sm text-gray-500">None yet. Connect a database above and use Save and pull now.</p>
      )}
      {data && data.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {data.map((item) => <SavedRow key={item.source_name} item={item} canEdit={canEdit} onChanged={changed} />)}
        </ul>
      )}
    </Card>
  )
}
