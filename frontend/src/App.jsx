import { Suspense, lazy } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import MainLayout from './layouts/MainLayout'
import PlaceholderPage from './pages/PlaceholderPage'
import NotFoundPage from './pages/NotFoundPage'
import OverviewPage from './pages/OverviewPage'
import { navigationItems } from './config/navigation'
import SettingsPage from './pages/SettingsPage'
import FileUploadPage from './pages/FileUploadPage'
import DataSourcesPage from './pages/DataSourcesPage'
import BronzePage from './pages/BronzePage'
import SilverPage from './pages/SilverPage'
import GoldPage from './pages/GoldPage'
import DashboardPage from './pages/DashboardPage'
import AssistantPage from './pages/AssistantPage'
import MonitoringPage from './pages/MonitoringPage'
import AuthGate from './components/auth/AuthGate'
import GuidePage from './pages/GuidePage'
import BuilderPage from './pages/BuilderPage'
import AboutPage from './pages/AboutPage'
import PublicAboutPage from './pages/PublicAboutPage'
import LineagePage from './pages/LineagePage'
import QualityPage from './pages/QualityPage'
import AlertsPage from './pages/AlertsPage'
import SharedDashboardPage from './pages/SharedDashboardPage'
import ShowcasePage from './pages/ShowcasePage'
import BiDashboardsPage from './pages/BiDashboardsPage'
// Loaded only when opened: the SQL editor (CodeMirror) is the biggest page
const SqlEditorPage = lazy(() => import('./pages/SqlEditorPage'))

// Modules that have a real page. Anything not listed shows the placeholder.
const pageComponents = {
  '/': OverviewPage,
  '/upload': FileUploadPage,
  '/settings': SettingsPage,
  '/sources': DataSourcesPage,
  '/bronze': BronzePage,
  '/silver': SilverPage,
  '/gold': GoldPage,
  '/dashboards': DashboardPage,
  '/assistant': AssistantPage,
  '/monitoring': MonitoringPage,
  '/lineage': LineagePage,
  '/quality': QualityPage,
  '/alerts': AlertsPage,
  '/builder': BuilderPage,
  '/about': AboutPage,
  '/showcase': ShowcasePage,
  '/bi': BiDashboardsPage,
  '/sql': SqlEditorPage,
}

function App() {
  // The guide is public: it shows without the login screen and without calling the backend
  const { pathname } = useLocation()
  if (pathname === '/guide') return <GuidePage />
  if (pathname === '/about-dataflow') return <PublicAboutPage />
  if (pathname.startsWith('/share/')) return <SharedDashboardPage pathname={pathname} />

  return (
    // AuthGate shows the login screen first when the backend has a password set
    <AuthGate>
      <Routes>
        <Route element={<MainLayout />}>
          {navigationItems.map((item) => {
            const Page = pageComponents[item.path]
            return (
              <Route
                key={item.path}
                path={item.path}
                element={
                  Page ? (
                    <Suspense fallback={<p className="text-sm text-slate-500">Loading…</p>}>
                      <Page />
                    </Suspense>
                  ) : (
                    <PlaceholderPage title={item.label} description={item.description} phase={item.phase} />
                  )
                }
              />
            )
          })}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </AuthGate>
  )
}

export default App