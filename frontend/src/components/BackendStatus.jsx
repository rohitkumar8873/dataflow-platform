import { RefreshCw, Server } from 'lucide-react'
import Card from './ui/Card'
import StatusBadge from './ui/StatusBadge'
import { useBackendHealth } from '../hooks/useBackendHealth'

function BackendStatus() {
  const { data, error, loading, refresh } = useBackendHealth()

  const badge = loading ? (
    <StatusBadge status="running" label="Checking..." />
  ) : error ? (
    <StatusBadge status="failed" label="Disconnected" />
  ) : (
    <StatusBadge status="success" label="Connected" />
  )

  return (
    <Card title="Backend status" action={badge}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Server className="h-5 w-5 text-slate-400 mt-0.5" />
          {error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : data ? (
            <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
              <dt className="text-slate-500">Service</dt>
              <dd className="text-slate-800">{data.service}</dd>
              <dt className="text-slate-500">Version</dt>
              <dd className="text-slate-800">{data.version}</dd>
              <dt className="text-slate-500">Environment</dt>
              <dd className="text-slate-800">{data.environment}</dd>
              <dt className="text-slate-500">Checked at</dt>
              <dd className="text-slate-800">{new Date(data.timestamp).toLocaleString()}</dd>
            </dl>
          ) : (
            <p className="text-sm text-slate-500">Contacting backend...</p>
          )}
        </div>
        <button
          onClick={refresh}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Retry
        </button>
      </div>
    </Card>
  )
}

export default BackendStatus