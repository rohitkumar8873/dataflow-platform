import { createElement as h, useState } from 'react'
import { CalendarClock, RefreshCw } from 'lucide-react'
import Card from '../ui/Card'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useNotebookRun } from '../../hooks/useNotebookRun'
import {
  listSavedApiSources, removeSavedApiSource, resetApiWatermark, runSavedApiSource, setApiOnSchedule,
} from '../../services/apiSourceService'
import NotebookResult from './NotebookResult'

const SMALL = 'rounded border px-2 py-1 text-xs font-medium disabled:opacity-50'

const host = (url) => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

function SavedRow({ item, canEdit, onChanged, pollMs }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const notebook = useNotebookRun({ onDone: onChanged, pollMs })
  const name = item.source_name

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
  const toggle = act('toggle', async () => {
    await setApiOnSchedule(name, !item.on_schedule)
    onChanged()
  })
  const runNow = act('run', async () => {
    notebook.clear()
    notebook.start(await runSavedApiSource(name, true))
  })
  const reset = act('reset', async () => {
    await resetApiWatermark(name)
    onChanged()
  })
  const remove = act('remove', async () => {
    await removeSavedApiSource(name)
    setConfirming(false)
    onChanged()
  })

  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 text-sm">
          <p className="font-medium text-gray-900">{name}</p>
          <p className="text-xs text-gray-500 [overflow-wrap:anywhere]">
            {host(item.url)} · {item.records_path ? <>records at <code>{item.records_path}</code></> : 'the AI finds the records each run'}
            {item.keep?.length > 0 && <> · adds {item.keep.join(', ')}</>}
          </p>
          <p className="text-xs text-gray-500">
            {item.incremental_column
              ? <>New rows by <code>{item.incremental_column}</code>, last seen {item.last_watermark ?? 'nothing yet'}</>
              : 'Loads every row each run'}
            {' · '}
            {item.last_fetched_at ? `last run ${String(item.last_fetched_at).replace('T', ' ').slice(0, 16)}, ${item.last_rows ?? 0} rows` : 'not run yet'}
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1 text-xs text-gray-700">
              {h('input', { type: 'checkbox', checked: Boolean(item.on_schedule), disabled: Boolean(busy), onChange: toggle,
                'aria-label': `Refresh ${name} on schedule` })}
              On schedule
            </label>
            <button type="button" onClick={runNow} disabled={Boolean(busy) || notebook.running}
              className={`${SMALL} border-indigo-300 text-indigo-700 hover:bg-indigo-50`}>
              {busy === 'run' || notebook.running ? 'Running…' : 'Run now'}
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
                <button type="button" onClick={() => setConfirming(false)}
                  className={`${SMALL} border-gray-300 text-gray-700`}>Cancel</button>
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
          Remove stops refreshing {name}. Its landed files and tables stay; use Delete source for those.
        </p>
      )}
      {(error || notebook.error) && <p className="text-xs text-red-600">{error || notebook.error}</p>}
      {notebook.run && <NotebookResult run={notebook.run} />}
    </li>
  )
}

export default function SavedApiSources({ version = 0, canEdit = true, onRefreshed, pollMs }) {
  const { data, error, loading, reload } = useAsyncData(listSavedApiSources, [version])
  const changed = () => {
    reload()
    onRefreshed?.()
  }
  const scheduled = (data || []).filter((s) => s.on_schedule).length
  return (
    <Card
      title="Saved API sources"
      action={
        <button onClick={reload} className="inline-flex items-center gap-1 rounded border border-slate-300 px-3 py-1.5 text-sm hover:bg-gray-50">
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      }
    >
      <p className="text-sm text-gray-600">
        <CalendarClock className="mr-1 inline h-4 w-4" aria-hidden="true" />
        Sources marked On schedule are fetched in Databricks before every scheduled pipeline run
        {data ? ` (${scheduled} of ${data.length})` : ''}. Set the schedule on Pipeline Monitoring.
      </p>
      {loading && <p className="text-sm text-gray-500">Loading…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {data && data.length === 0 && (
        <p className="text-sm text-gray-500">
          None yet. Add data from an API above, then use Save for scheduled refresh.
        </p>
      )}
      {data && data.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {data.map((item) => (
            <SavedRow key={item.source_name} item={item} canEdit={canEdit} onChanged={changed} pollMs={pollMs} />
          ))}
        </ul>
      )}
    </Card>
  )
}
