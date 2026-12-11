import { Database, FileUp, Layers, Filter, Sigma, Activity } from 'lucide-react'
import Card from '../components/ui/Card'
import StatCard from '../components/ui/StatCard'
import StatusBadge from '../components/ui/StatusBadge'
import { navigationItems } from '../config/navigation'
import BackendStatus from '../components/BackendStatus'

const CURRENT_PHASE = 2

// KPI definitions. Values become live as each phase is built.
const stats = [
  { label: 'Data Sources', value: '—', icon: Database, tone: 'indigo', hint: 'Live from Phase 4' },
  { label: 'Uploaded Files', value: '—', icon: FileUp, tone: 'slate', hint: 'Live from Phase 4' },
  { label: 'Bronze Tables', value: '—', icon: Layers, tone: 'amber', hint: 'Live from Phase 5' },
  { label: 'Silver Tables', value: '—', icon: Filter, tone: 'slate', hint: 'Live from Phase 6' },
  { label: 'Gold Tables', value: '—', icon: Sigma, tone: 'yellow', hint: 'Live from Phase 7' },
  { label: 'Pipeline Runs', value: '—', icon: Activity, tone: 'emerald', hint: 'Live from Phase 10' },
]

function OverviewPage() {
  const roadmap = [...navigationItems].sort((a, b) => a.phase - b.phase)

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
          <StatCard key={stat.label} {...stat} />
        ))}
      </div>

      <Card title="Platform roadmap" action={<StatusBadge status="running" label={`Phase ${CURRENT_PHASE}`} />}>
        <ul className="divide-y divide-slate-100">
          {roadmap.map(({ path, label, icon: Icon, phase }) => (
            <li key={path} className="flex items-center justify-between py-3">
              <div className="flex items-center gap-3">
                <Icon className="h-4 w-4 text-slate-400" />
                <span className="text-sm text-slate-700">{label}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-400">Phase {phase}</span>
                {phase === CURRENT_PHASE ? (
                  <StatusBadge status="running" label="In progress" />
                ) : phase < CURRENT_PHASE ? (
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