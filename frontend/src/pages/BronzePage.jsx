import { useEffect, useState } from 'react'
import { Play, RefreshCw, RotateCcw } from 'lucide-react'
import Card from '../components/ui/Card'
import StatusBadge from '../components/ui/StatusBadge'
import PreviewTable from '../components/upload/PreviewTable'
import { useAsyncData } from '../hooks/useAsyncData'
import * as bronze from '../services/bronzeService'
import { listSources } from '../services/sourceService'
import RunDetailsDrawer from '../components/pipeline/RunDetailsDrawer'
import BronzeDeletePanel from '../components/bronze/BronzeDeletePanel'
import { getRole } from '../services/authToken'
import { useElapsed } from '../hooks/useElapsed'

const buttonClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50'
const primaryButtonClass =
  'inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50'

const POLL_MS = 5000

// Map a pipeline update state to our StatusBadge tones
function badgeFor(update) {
  if (!update) return <StatusBadge status="planned" label="Never run" />
  if (update.is_active) return <StatusBadge status="running" label={update.state} />
  if (update.state === 'COMPLETED') return <StatusBadge status="success" label="Completed" />
  return <StatusBadge status="failed" label={update.state} />
}

// ---------- Pipeline: run + live status ----------
function PipelineCard({ onCompleted }) {
  const [status, setStatus] = useState(null)
  const [error, setError] = useState(null)
  const [starting, setStarting] = useState(false)
  const [pollKey, setPollKey] = useState(0) // bump to start polling again
  const [detailsOpen, setDetailsOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    let timer
    async function poll() {
      try {
        const result = await bronze.getBronzeStatus()
        if (cancelled) return
        setStatus(result)
        setError(null)
        if (result.update?.is_active) {
          timer = setTimeout(poll, POLL_MS) // keep polling while the run is active
        } else if (pollKey > 0 && result.update?.state === 'COMPLETED') {
          onCompleted() // tell the page that new data landed
        }
      } catch (err) {
        if (!cancelled) setError(err.message)
      }
    }
    poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollKey])

  async function run(fullRefresh) {
    if (fullRefresh && !window.confirm('Full refresh deletes and reloads all Bronze tables. Continue?')) return
    setStarting(true)
    setError(null)
    try {
      await bronze.runBronzePipeline(fullRefresh)
      setPollKey((k) => k + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setStarting(false)
    }
  }

  const update = status?.update
  const busy = starting || update?.is_active
  const elapsed = useElapsed(update?.creation_time, update?.is_active)

  return (
    <Card title="Bronze pipeline" action={badgeFor(update)}>
      <RunDetailsDrawer open={detailsOpen} updateId={update?.update_id}
        onClose={() => setDetailsOpen(false)} errors={status?.errors ?? []} />
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => run(false)} disabled={busy} className={primaryButtonClass}>
          <Play className="h-4 w-4" /> {busy ? 'Running...' : 'Run pipeline'}
        </button>
        <button onClick={() => run(true)} disabled={busy} className={buttonClass}>
          <RotateCcw className="h-4 w-4" /> Full refresh
        </button>
        <button onClick={() => setPollKey((k) => k + 1)} className={buttonClass}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
        <button onClick={() => setDetailsOpen(true)} disabled={!update} className={buttonClass}>
          Details
        </button>
        {update && (
          <span className="text-xs text-slate-500">
            Last run started {new Date(update.creation_time).toLocaleString()}
            {elapsed && ` · running for ${elapsed}`}
          </span>
        )}
      </div>
      {update?.is_active && (
        <p className="mt-3 text-sm text-slate-500">
          Running on serverless compute. This page checks the status every {POLL_MS / 1000} seconds.
        </p>
      )}
      {error && <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      {status?.errors?.length > 0 && (
        <div className="mt-3 space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {status.errors.map((message, i) => (
            <p key={i} className="break-words">
              {message}
            </p>
          ))}
        </div>
      )}
    </Card>
  )
}

// ---------- Sources: register / enable / disable / preview ----------
function SourcesCard({ selected, onSelect }) {
  const uploaded = useAsyncData(listSources)
  const registered = useAsyncData(bronze.listBronzeSources)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)

  const configByName = Object.fromEntries((registered.data ?? []).map((s) => [s.source_name, s]))

  async function act(name, action) {
    setBusy(name)
    setError(null)
    try {
      await action()
      registered.reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(null)
    }
  }

  const loading = uploaded.loading || registered.loading
  const loadError = uploaded.error || registered.error

  return (
    <Card title="Sources">
      {loading ? (
        <p className="text-sm text-slate-500">Loading... (the SQL warehouse may take up to a minute to start)</p>
      ) : loadError ? (
        <p className="text-sm text-red-600">{loadError}</p>
      ) : uploaded.data.length === 0 ? (
        <p className="text-sm text-slate-500">No sources yet. Upload a file first.</p>
      ) : (
        <div className="divide-y divide-slate-100">
          {uploaded.data.map((source) => {
            const config = configByName[source.source_name]
            const isBusy = busy === source.source_name
            return (
              <div key={source.source_name} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-slate-800">{source.source_name}</p>
                  <p className="text-xs text-slate-500">
                    {source.file_count} file(s) · {source.latest_file_type}
                    {config && <> · target <span className="font-mono">{config.target_table}</span></>}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {!config ? (
                    <>
                      <StatusBadge status="planned" label="Not registered" />
                      <button
                        disabled={isBusy}
                        onClick={() => act(source.source_name, () => bronze.registerBronzeSource(source.source_name))}
                        className={primaryButtonClass}
                      >
                        {isBusy ? 'Registering...' : 'Register'}
                      </button>
                    </>
                  ) : (
                    <>
                      <StatusBadge
                        status={config.enabled ? 'success' : 'planned'}
                        label={config.enabled ? 'Enabled' : 'Disabled'}
                      />
                      <button
                        disabled={isBusy}
                        onClick={() =>
                          act(source.source_name, () =>
                            bronze.setBronzeSourceEnabled(source.source_name, !config.enabled),
                          )
                        }
                        className={buttonClass}
                      >
                        {config.enabled ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        onClick={() => onSelect(source.source_name)}
                        className={selected === source.source_name ? primaryButtonClass : buttonClass}
                      >
                        Preview
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
      {error && <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      {getRole() !== 'guest' && (registered.data ?? []).length > 0 && (
        <BronzeDeletePanel
          sources={registered.data.map((s) => s.source_name)}
          onDeleted={(out) => {
            if (selected === out.source_name) onSelect(null)
            registered.reload()
          }}
        />
      )}
    </Card>
  )
}

// ---------- Preview of one Bronze table ----------
function TablePreview({ sourceName }) {
  const { data, error, loading, reload } = useAsyncData(() => bronze.previewBronzeTable(sourceName), [sourceName])
  const columns = (data?.columns ?? []).map((name) => ({ name, type: '' }))

  return (
    <Card
      title={`Preview: ${data?.table ?? sourceName}`}
      action={
        <div className="flex items-center gap-3">
          {data && <span className="text-xs text-slate-500">{data.row_count} rows in table · newest 50 shown</span>}
          <button onClick={reload} className={buttonClass}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        </div>
      }
    >
      {loading ? (
        <p className="text-sm text-slate-500">Loading...</p>
      ) : error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : data.rows.length === 0 ? (
        <p className="text-sm text-slate-500">The table is empty.</p>
      ) : (
        <PreviewTable columns={columns} rows={data.rows} />
      )}
    </Card>
  )
}

// ---------- Page ----------
function BronzePage() {
  const [selected, setSelected] = useState(null)
  const [dataVersion, setDataVersion] = useState(0) // bumps after each completed run

  return (
    <div className="space-y-6">
      <PipelineCard onCompleted={() => setDataVersion((v) => v + 1)} />
      <SourcesCard selected={selected} onSelect={setSelected} />
      {selected && <TablePreview key={`${selected}-${dataVersion}`} sourceName={selected} />}
    </div>
  )
}

export default BronzePage
