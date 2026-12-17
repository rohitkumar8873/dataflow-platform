import { createElement as h, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, LifeBuoy } from 'lucide-react'
import { API_PROBLEMS, API_STEPS } from '../../config/apiHelp'

const STORAGE_KEY = 'dataflow.apiHelpOpen'

const readOpen = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'closed'
  } catch {
    return true
  }
}

function List({ items, numbered }) {
  return (
    <ol className="space-y-2">
      {items.map(([title, text], i) => (
        <li key={title} className="flex gap-2 text-sm">
          <span className={`mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full text-xs font-semibold ${numbered ? 'bg-indigo-100 text-indigo-700' : 'bg-amber-100 text-amber-700'}`}>
            {numbered ? i + 1 : '!'}
          </span>
          <span>
            <span className="font-medium text-slate-800">{title}.</span>{' '}
            <span className="text-slate-600">{text}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

// Short help for the API part of Data Sources. Open by default; the choice is remembered in this browser.
export default function ApiHelpPanel() {
  const [open, setOpen] = useState(readOpen)
  const toggle = () => {
    const next = !open
    setOpen(next)
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'open' : 'closed')
    } catch {
      // private mode: just don't remember
    }
  }
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <button type="button" onClick={toggle} aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-3 text-left">
        <LifeBuoy className="h-5 w-5 text-indigo-600" aria-hidden="true" />
        <span className="flex-1 font-semibold text-slate-900">How to pull data from an API, and what to do if it fails</span>
        <Chevron className="h-4 w-4 text-slate-500" aria-hidden="true" />
      </button>
      {open && (
        <div className="grid gap-6 border-t border-slate-100 px-4 py-4 md:grid-cols-2">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Steps</h3>
            <List items={API_STEPS} numbered />
          </div>
          <div className="space-y-3">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">If something goes wrong</h3>
            <List items={API_PROBLEMS} />
          </div>
          <p className="text-xs text-slate-500 md:col-span-2">
            Your API key only goes to the backend and a Databricks secret scope, never into this page, the notebook or
            the tables. Want a free API to try? DummyJSON users or the USGS earthquake feed need no key. More in the{' '}
            {h(Link, { to: '/guide#api', className: 'text-indigo-600 underline' }, 'full guide')}.
          </p>
        </div>
      )}
    </section>
  )
}
