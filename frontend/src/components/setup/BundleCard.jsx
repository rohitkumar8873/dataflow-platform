import { useState } from 'react'
import { downloadBundle } from '../../services/setupService'

export default function BundleCard() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const download = async () => {
    setBusy(true)
    setError('')
    try {
      await downloadBundle()
    } catch (e) {
      setError(e.message || 'Could not build the bundle.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3 rounded-lg border bg-white p-4">
      <h2 className="text-lg font-semibold">Databricks Asset Bundle</h2>
      <p className="text-sm text-gray-600">
        Download this catalog&apos;s pipeline as a bundle (databricks.yml, the pipeline, a refresh job and the code) to
        keep it in Git and deploy it with the Databricks CLI. No credentials are inside: the CLI uses your own login.
      </p>
      <button
        type="button"
        onClick={download}
        disabled={busy}
        className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
      >
        {busy ? 'Building…' : 'Download Databricks bundle'}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </section>
  )
}
