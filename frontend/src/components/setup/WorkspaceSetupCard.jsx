import { useEffect, useState } from 'react'
import { getSetupStatus, runWorkspaceSetup } from '../../services/setupService'
import apiClient from '../../services/apiClient'
import { getCatalog, setCatalog } from '../../services/catalogChoice'

// Catalogs a user can pick (system and sample catalogs left out)
async function fetchCatalogNames() {
  const { data } = await apiClient.get('/api/databricks/catalogs', { timeout: 60000 })
  return data
    .filter((c) => !String(c.type || '').includes('SYSTEM') && c.name !== 'samples')
    .map((c) => c.name)
}

// "Set up my workspace": shows what DataFlow needs in the current workspace and creates what is missing.
// Safe to run again: every step uses IF NOT EXISTS on the backend.
function WorkspaceSetupCard() {
  const [status, setStatus] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [reload, setReload] = useState(0)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState(null)
  const [runError, setRunError] = useState('')
  const [catalogs, setCatalogs] = useState([])

  useEffect(() => {
    let active = true
    fetchCatalogNames()
      .then((names) => active && setCatalogs(names))
      .catch(() => {}) // guests can't list catalogs: no dropdown for them
    return () => {
      active = false
    }
  }, [])

  function refreshCatalogs() {
    fetchCatalogNames().then(setCatalogs).catch(() => {})
  }

  // Switching catalog reloads the app, so every page loads its data from the new catalog
  function chooseCatalog(event) {
    setCatalog(event.target.value)
    window.location.reload()
  }

  useEffect(() => {
    let active = true
    getSetupStatus()
      .then((data) => {
        if (!active) return
        setStatus(data)
        setLoadError('')
      })
      .catch((err) => {
        if (active) setLoadError(err.message)
      })
    return () => {
      active = false
    }
  }, [reload])

  async function setUp() {
    setRunning(true)
    setRunError('')
    setResult(null)
    try {
      setResult(await runWorkspaceSetup())
      setReload((n) => n + 1)
    } catch (err) {
      setRunError(err.message)
    } finally {
      setRunning(false)
    }
  }

  const ready = status?.ready

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
        <h2 className="text-sm font-semibold text-slate-800">Workspace setup</h2>
        {status && (
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
            ready ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
            {ready ? 'Ready' : 'Needs setup'}
          </span>
        )}
      </div>

      <div className="space-y-4 px-6 py-4">
        {catalogs.length > 0 && (
          <label className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-700">
            DataFlow catalog
            <select value={getCatalog()} onChange={chooseCatalog} onFocus={refreshCatalogs}
              className="rounded-md border border-slate-300 px-2 py-1 text-sm font-normal">
              <option value="">Default</option>
              {catalogs.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            <span className="text-xs font-normal text-slate-500">
              Every page works in this catalog. Each catalog has its own pipeline.
            </span>
          </label>
        )}
        {!status && !loadError && <p className="text-sm text-slate-500">Checking this workspace…</p>}
        {loadError && <p className="text-sm text-red-600">{loadError}</p>}

        {status && (
          <ul className="space-y-2">
            {status.items.map((item) => (
              <li key={item.step} className="flex items-start gap-2 text-sm">
                <span className={item.ok ? 'text-emerald-600' : 'text-amber-600'}>{item.ok ? '✓' : '○'}</span>
                <div>
                  <p className="text-slate-700">{item.label}</p>
                  {!item.ok && <p className="text-xs text-slate-500">Missing: {item.missing.join(', ')}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}

        {status && !ready && (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={setUp} disabled={running}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
              {running ? 'Setting up…' : 'Set up my workspace'}
            </button>
            <p className="text-xs text-slate-500">
              {running
                ? 'The SQL warehouse may need a minute to start.'
                : `Creates the "${status.catalog}" catalog, its schemas, the landing volume and config tables, and deploys the pipeline. Nothing existing is changed.`}
            </p>
          </div>
        )}

        {runError && <p className="text-sm text-red-600">{runError}</p>}

        {result && (
          <div className="rounded-md bg-slate-50 p-3 text-xs">
            <p className="mb-2 font-medium text-slate-700">{result.ok ? 'Setup finished' : 'Setup stopped'}</p>
            <ul className="space-y-1">
              {result.steps.map((step) => (
                <li key={step.step} className={step.status === 'done' ? 'text-emerald-700' : 'text-red-600'}>
                  {step.status === 'done' ? '✓' : '✗'} {step.label}
                  {step.detail ? ` (${step.detail})` : ''}
                  {step.error ? `: ${step.error}` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}

export default WorkspaceSetupCard
