import { useState } from 'react'
import { downloadBundle, downloadProject } from '../../services/setupService'

const BUTTON = 'rounded px-4 py-2 text-sm font-medium disabled:opacity-50'

export default function BundleCard() {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const run = async (which, download) => {
    setBusy(which)
    setError('')
    try {
      await download()
    } catch (e) {
      setError(e.message || 'Could not build the download.')
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="space-y-3 rounded-lg border bg-white p-4">
      <h2 className="text-lg font-semibold">Export</h2>
      <p className="text-sm text-gray-600">
        <strong>Project</strong>: everything you built in this catalog (Bronze sources, Silver rules, Gold tables,
        dashboards) as JSON, plus the bundle. <strong>Bundle</strong>: only the Databricks Asset Bundle, to deploy
        with the Databricks CLI. No credentials are inside either one.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => run('project', downloadProject)} disabled={Boolean(busy)}
          className={`${BUTTON} bg-indigo-600 text-white hover:bg-indigo-700`}>
          {busy === 'project' ? 'Building…' : 'Download project'}
        </button>
        <button type="button" onClick={() => run('bundle', downloadBundle)} disabled={Boolean(busy)}
          className={`${BUTTON} border border-gray-300 text-gray-700 hover:bg-gray-50`}>
          {busy === 'bundle' ? 'Building…' : 'Download Databricks bundle'}
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </section>
  )
}
