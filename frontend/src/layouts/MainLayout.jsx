import { Outlet, useLocation } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import CatalogBadge from '../components/CatalogBadge'
import { navigationItems } from '../config/navigation'

function MainLayout() {
  const { pathname } = useLocation()
  const current = navigationItems.find((item) => item.path === pathname)

  return (
    <div className="flex h-screen bg-slate-100">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-16 bg-white border-b border-slate-200 flex items-center gap-4 px-8">
          <h1 className="text-lg font-semibold text-slate-800">{current?.label ?? 'DataFlow'}</h1>
          <CatalogBadge />
        </header>
        <main className="flex-1 overflow-y-auto p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export default MainLayout