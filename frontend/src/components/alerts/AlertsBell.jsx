import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { ALERTS_EVENT, getAlerts } from '../../services/alertsService'
import { ALERTS_REFRESH_EVENT } from '../pipeline/PipelineStatusBar'

// Header bell: how many critical and warning alerts there are. Read once when the app opens, again when a
// pipeline run ends, and whenever the Alerts page reloads (it passes its counts, so no second request).
export default function AlertsBell() {
  const [counts, setCounts] = useState(null)

  useEffect(() => {
    let active = true
    const load = () => getAlerts().then((d) => active && setCounts(d.counts)).catch(() => active && setCounts(null))
    const fromPage = (e) => setCounts(e.detail)
    load()
    window.addEventListener(ALERTS_REFRESH_EVENT, load)
    window.addEventListener(ALERTS_EVENT, fromPage)
    return () => {
      active = false
      window.removeEventListener(ALERTS_REFRESH_EVENT, load)
      window.removeEventListener(ALERTS_EVENT, fromPage)
    }
  }, [])

  const urgent = (counts?.critical ?? 0) + (counts?.warning ?? 0)
  const tone = counts?.critical ? 'bg-red-600' : 'bg-amber-500'
  return (
    <Link to="/alerts" aria-label={urgent ? `Alerts: ${urgent} need attention` : 'Alerts'} title="Alerts"
      className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
      <Bell className="h-5 w-5" />
      {urgent > 0 && (
        <span className={`absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-semibold text-white ${tone}`}>
          {urgent > 9 ? '9+' : urgent}
        </span>
      )}
    </Link>
  )
}
