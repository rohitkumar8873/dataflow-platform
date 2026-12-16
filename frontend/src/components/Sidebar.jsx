import { NavLink } from 'react-router-dom'
import { Workflow } from 'lucide-react'
import { navigationItems } from '../config/navigation'
import ConnectLink from './ui/ConnectLink'

function Sidebar() {
  return (
    <aside className="w-64 shrink-0 bg-slate-900 text-slate-300 flex flex-col">
      {/* Brand */}
      <div className="h-16 flex items-center gap-2 px-6 border-b border-slate-800">
        <Workflow className="h-6 w-6 text-indigo-400" />
        <span className="text-lg font-semibold text-white">DataFlow</span>
      </div>

      {/* Links generated from navigation config */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {navigationItems.map(({ path, label, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            end={path === '/'}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800 hover:text-white'
              }`
            }
          >
            <Icon className="h-5 w-5" />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="space-y-2 p-4 text-xs text-slate-500 border-t border-slate-800">
        <ConnectLink className="flex items-center gap-1.5 text-indigo-300 hover:text-white" />
        <div>v0.1.0 · {import.meta.env.PROD ? 'Live' : 'Local'}</div>
      </div>
    </aside>
  )
}

export default Sidebar