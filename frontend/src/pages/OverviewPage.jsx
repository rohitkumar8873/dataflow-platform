import { useEffect, useState } from 'react'
import { Database, FileUp, Layers, Filter, Sigma, Activity } from 'lucide-react'
import Card from '../components/ui/Card'
import StatCard from '../components/ui/StatCard'
import StatusBadge from '../components/ui/StatusBadge'
import { navigationItems } from '../config/navigation'
import BackendStatus from '../components/BackendStatus'
import { listSources } from '../services/sourceService'
import { listUploads } from '../services/uploadService'
import { listBronzeSources } from '../services/bronzeService'
import { listSilverConfigs } from '../services/silverService'
import { listGoldTables } from '../services/goldService'
import { getRuns } from '../services/monitoringService'
import { countOf, latestRunState } from '../utils/overviewStats'

// All 12 phases of the build are complete
const COMPLETED_PHASE = 12

// Each KPI says which existing API it reads and how to turn the answer into a value
const stats = [
  { key: 'sources', label: 'Data Sources', icon: Database, tone: 'indigo', hint: 'Registered sources', load: listSources, read: countOf },
  { key: 'uploads', label: 'Recent Uploads', icon: FileUp, tone: 'slate', hint: 'Latest 20 files', load: () => listUploads(20), read: countOf },
  { key: 'bronze', label: 'Bronze Tables', icon: Layers, tone: 'amber', hint: 'Sources ingested to Bronze', load: listBronzeSources, read: countOf },
  { key: 'silver', label: 'Silver Tables', icon: Filter, tone: 'slate', hint: 'Sources with Silver rules', load: listSilverConfigs, read: countOf },
  { key: 'gold', label: 'Gold Tables', icon: Sigma, tone: 'yellow', hint: 'Business tables', load: listGoldTables, read: countOf },
  { key: 'runs', label: 'Latest Pipeline Run', icon: Activity, tone: 'emerald', hint: 'From Pipeline Monitoring', load: () => getRuns(1), read: latestRunState },
]

function OverviewPage() {
  const roadmap = [...navigationItems].sort((a, b) => a.phase - b.phase)
  const [values, setValues] = useState({}) // key -> value, or 'error'

  useEffect(() => {
    let active = true
    // Each card loads on its own, so one slow or failing API doesn't block the others
    stats.forEach(({ key, load, read }) => {
      load()
        .then((data) => active && setValues((v) => ({ ...v, [key]: read(data) ?? '—' })))
        .catch(() => active && setValues((v) => ({ ...v, [key]: 'error' })))
    })
    return () => {
      active = false
    }
  }, [])

  function cardProps({ key, label, icon, tone, hint }) {
    if (!(key in values)) return { label, icon, tone, hint: 'Loading… (first load can take a minute)', value: '…' }
    if (values[key] === 'error') return { label, icon, tone, hint: 'Could not load', value: '—' }
    return { label, icon, tone, hint, value: values[key] }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-slate-800">Welcome to DataFlow</h2>
        <p className="mt-1 text-slate-600">
          Upload data, ingest it into Databricks, transform it through Bronze, Silver and Gold, and explore it with
          dashboards and AI.
        </p>
      </div>
      <BackendStatus />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {stats.map((stat) => (
          <StatCard key={stat.key} {...cardProps(stat)} />
        ))}
      </div>

      <Card
        title="Platform roadmap"
        action={<StatusBadge status="success" label={`All ${COMPLETED_PHASE} phases done`} />}
      >
        <ul className="divide-y divide-slate-100">
          {roadmap.map(({ path, label, icon: Icon, phase }) => (
            <li key={path} className="flex items-center justify-between py-3">
              <div className="flex items-center gap-3">
                <Icon className="h-4 w-4 text-slate-400" />
                <span className="text-sm text-slate-700">{label}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-400">Phase {phase}</span>
                {phase <= COMPLETED_PHASE ? (
                  <StatusBadge status="success" label="Done" />
                ) : (
                  <StatusBadge status="planned" label="Planned" />
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}

export default OverviewPage
