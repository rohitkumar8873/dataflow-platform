import { Routes, Route } from 'react-router-dom'
import MainLayout from './layouts/MainLayout'
import PlaceholderPage from './pages/PlaceholderPage'
import NotFoundPage from './pages/NotFoundPage'
import { navigationItems } from './config/navigation'

function App() {
  return (
    <Routes>
      {/* Every page inside this route shares the sidebar layout */}
      <Route element={<MainLayout />}>
        {navigationItems.map((item) => (
          <Route
            key={item.path}
            path={item.path}
            element={
              <PlaceholderPage title={item.label} description={item.description} phase={item.phase} />
            }
          />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export default App