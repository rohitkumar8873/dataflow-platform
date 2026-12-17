import { createElement as h, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, BookOpen, X } from 'lucide-react'
import { guideSections } from '../config/guideSteps'
import ConnectLink from '../components/ui/ConnectLink'

// Public "How to use DataFlow" page at /guide. App.jsx shows it before the login screen,
// so anyone can read it. Text lives in config/guideSteps.js, screenshots in public/guide/.
// Images are made with createElement (h) instead of JSX tags; it renders exactly the same.

function Shot({ block, onOpen }) {
  return (
    <div className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <button type="button" onClick={() => onOpen(block)} title="Click to enlarge"
        className="cursor-zoom-in overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500">
        {h('img', { src: `/guide/${block.img}`, alt: block.alt, loading: 'lazy', className: 'block w-full' })}
      </button>
      <ol className="space-y-3">
        {block.items.map(([title, text], i) => (
          <li key={i} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-500 text-sm font-bold text-white">
              {i + 1}
            </span>
            <div>
              <p className="font-semibold text-slate-900">{title}</p>
              <p className="text-sm text-slate-600">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

function Block({ block, onOpen }) {
  if (block.type === 'heading') {
    return <h3 className="mt-10 text-lg font-semibold text-slate-900">{block.text}</h3>
  }
  if (block.type === 'text') {
    return <p className="mt-2 max-w-3xl text-slate-600">{block.text}</p>
  }
  if (block.type === 'tip') {
    return (
      <p className="mt-6 rounded-lg border-l-4 border-orange-500 bg-orange-50 px-4 py-3 text-sm text-slate-700">
        <span className="font-semibold text-orange-700">{block.label}</span> {block.text}
      </p>
    )
  }
  if (block.type === 'faq') {
    return (
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {block.items.map(([question, answer]) => (
          <div key={question} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="font-semibold text-slate-900">{question}</p>
            <p className="mt-1 text-sm text-slate-600 [overflow-wrap:anywhere]">{answer}</p>
          </div>
        ))}
      </div>
    )
  }
  return <Shot block={block} onOpen={onOpen} />
}

function GuidePage() {
  const navigate = useNavigate()
  const [zoom, setZoom] = useState(null)

  // Escape closes an enlarged screenshot
  useEffect(() => {
    if (!zoom) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') setZoom(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoom])

  const jump = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })

  // /guide#api (linked from other pages) opens at that section
  useEffect(() => {
    const id = window.location.hash.slice(1)
    if (id) document.getElementById(id)?.scrollIntoView()
  }, [])

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <button type="button" onClick={() => navigate('/')}
            className="mb-6 inline-flex items-center gap-2 text-sm text-indigo-200 hover:text-white">
            <ArrowLeft size={16} /> Back to DataFlow
          </button>
          <h1 className="flex items-center gap-3 text-4xl font-extrabold tracking-tight">
            <BookOpen size={36} /> How to use DataFlow
          </h1>
          <p className="mt-3 max-w-3xl text-slate-300">
            Upload a file, or pull data from an API or a database, then clean it, summarise it and explore it.
            DataFlow runs your data through Bronze (raw), Silver (cleaned) and Gold (business tables) on Databricks.
            Each step has a screenshot with numbered orange markers, and the list next to it explains each number.
          </p>
        </div>
      </header>

      <nav className="sticky top-0 z-10 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 py-2 sm:px-6">
          {guideSections.map((s) => (
            <button key={s.id} type="button" onClick={() => jump(s.id)}
              className="shrink-0 rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-indigo-700">
              {s.nav}
            </button>
          ))}
        </div>
      </nav>

      <main>
        {guideSections.map((s, i) => (
          <section key={s.id} id={s.id}
            className={`scroll-mt-16 border-b border-slate-200 py-12 ${i % 2 ? 'bg-white' : ''}`}>
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <p className="text-sm font-semibold text-indigo-600">{s.step}</p>
              <h2 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">{s.title}</h2>
              {s.blocks.map((b, j) => (
                <Block key={j} block={b} onOpen={setZoom} />
              ))}
            </div>
          </section>
        ))}
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-8 text-sm text-slate-500 sm:px-6">
        <span>Click any screenshot to enlarge it. Press Escape or click again to close.</span>
        <span className="flex items-center gap-2">
          Questions or ideas? <ConnectLink />
        </span>
      </footer>

      {zoom && (
        <div role="dialog" aria-label={zoom.alt} onClick={() => setZoom(null)}
          className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-slate-950/90 p-4">
          <button type="button" aria-label="Close" className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white">
            <X size={20} />
          </button>
          {h('img', { src: `/guide/${zoom.img}`, alt: zoom.alt, className: 'max-h-full max-w-full rounded-lg' })}
        </div>
      )}
    </div>
  )
}

export default GuidePage
