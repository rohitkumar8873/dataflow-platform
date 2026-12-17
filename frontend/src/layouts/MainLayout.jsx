import { Outlet, useLocation } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import CatalogBadge from '../components/CatalogBadge'
import PipelineStatusBar from '../components/pipeline/PipelineStatusBar'
import AlertsBell from '../components/alerts/AlertsBell'
import ProjectNameForm from '../components/project/ProjectNameForm'
import { navigationItems } from '../config/navigation'
import { useProjectInfo } from '../hooks/useProjectInfo'
import { getRole } from '../services/authToken'

function MainLayout() {
  const { pathname } = useLocation()
  const current = navigationItems.find((item) => item.path === pathname)
  const { info, setInfo } = useProjectInfo()
  // First visit to a catalog: ask for the project name before anything else (guests can't save, so they skip it)
  const askName = info && !info.named && getRole() !== 'guest' && pathname !== '/settings'

  return (
    <div className="flex h-screen bg-slate-100">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-16 bg-white border-b border-slate-200 flex items-center gap-4 px-8">
          <div className="min-w-0">
            {info?.named && <p className="truncate text-xs font-medium text-indigo-600" title={info.tagline}>{info.name}</p>}
            <h1 className="text-lg font-semibold text-slate-800">{current?.label ?? 'DataFlow'}</h1>
          </div>
          <CatalogBadge />
          <div className="ml-auto flex items-center gap-3">
            <PipelineStatusBar />
            <AlertsBell />
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-8">
          {askName ? (
            <div className="mx-auto mt-8 max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <ProjectNameForm info={info} firstTime onSaved={setInfo} />
            </div>
          ) : (
            <Outlet context={{ project: info, setProject: setInfo }} />
          )}
        </main>
      </div>
    </div>
  )
}

export default MainLayout
