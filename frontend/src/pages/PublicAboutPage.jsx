import { useNavigate } from 'react-router-dom'
import { ArrowLeft, BookOpen } from 'lucide-react'
import AboutPage from './AboutPage'

// Public About page at /about-dataflow, opened from the login screen.
// App.jsx shows it before the login screen. It never shows the setup steps.
function PublicAboutPage() {
  const navigate = useNavigate()
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <button type="button" onClick={() => navigate('/')}
            className="inline-flex items-center gap-2 text-sm text-indigo-200 hover:text-white">
            <ArrowLeft size={16} /> Back to DataFlow
          </button>
          <button type="button" onClick={() => navigate('/guide')}
            className="inline-flex items-center gap-2 text-sm text-indigo-200 hover:text-white">
            <BookOpen size={16} /> How to use DataFlow
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <AboutPage publicView />
      </main>
    </div>
  )
}

export default PublicAboutPage
