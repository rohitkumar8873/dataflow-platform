import { useEffect, useState } from 'react'
import { Eye } from 'lucide-react'
import ChartCard from '../components/dashboard/ChartCard'
import { getSharedDashboard } from '../services/dashboardService'
import { parseSharePath } from '../utils/shareLink'

// Public, read-only dashboard at /share/<catalog>/<token>. App.jsx shows it before the login screen.
// All charts arrive in one answer, already queried on the server; this page can't change anything.
const when = (iso) => (iso ? new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')

export default function SharedDashboardPage({ pathname }) {
  const link = parseSharePath(pathname)
  const catalog = link?.catalog
  const token = link?.token
  const [state, setState] = useState({ loading: Boolean(link), data: null, error: link ? '' : 'This link is not complete. Ask for a new one.' })

  useEffect(() => {
    if (!catalog || !token) return undefined
    let active = true
    getSharedDashboard(catalog, token)
      .then((data) => active && setState({ loading: false, data, error: '' }))
      .catch((e) => active && setState({ loading: false, data: null, error: e.message }))
    return () => {
      active = false
    }
  }, [catalog, token])

  const data = state.data
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <p className="font-semibold">DataFlow</p>
          <p className="inline-flex items-center gap-2 text-sm text-indigo-200"><Eye size={16} /> Shared dashboard · read-only</p>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6">
        {state.loading && <p className="text-slate-500">Loading the dashboard… the first load can take a minute while the data warehouse starts.</p>}
        {state.error && <p className="rounded-lg bg-red-50 p-4 text-red-700">{state.error}</p>}
        {data && (
          <>
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">{data.dashboard_name}</h1>
              <p className="mt-1 text-sm text-slate-500">Data as of {when(data.loaded_at)} · this link works until {when(data.expires_at)}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {data.charts.map((c, i) => (
                <ChartCard key={i} chart={c} data={{ rows: c.rows, error: c.error }} />
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  )
}
