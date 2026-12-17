import { createElement as h, useState } from 'react'
import { FolderKanban } from 'lucide-react'
import { updateProjectInfo } from '../../services/projectService'

// Name (and one-line description) of the project in this catalog. Used on first visit and in Settings.
export default function ProjectNameForm({ info, onSaved, firstTime = false }) {
  const [name, setName] = useState(info?.name || '')
  const [tagline, setTagline] = useState(info?.tagline || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  const save = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      const out = await updateProjectInfo({ name, tagline })
      setSaved(!firstTime)
      onSaved?.(out)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm'
  return h('form', { onSubmit: save, className: 'space-y-4', 'aria-label': 'Project name' },
    firstTime && (
      <div key="intro" className="space-y-1">
        <FolderKanban className="h-8 w-8 text-indigo-600" aria-hidden="true" />
        <h2 className="text-xl font-semibold text-slate-900">Name your project</h2>
        <p className="text-sm text-slate-600">
          Each catalog is one project. The name shows at the top of every page and on your showcase site.
          This project lives in the catalog <code>{info?.catalog}</code>.
        </p>
      </div>
    ),
    <label key="name" className="block space-y-1 text-sm">
      <span className="font-medium text-slate-700">Project name</span>
      {h('input', { className: field, value: name, maxLength: 80, required: true, placeholder: 'e.g. Retail sales analytics',
        onChange: (e) => setName(e.target.value) })}
    </label>,
    <label key="tagline" className="block space-y-1 text-sm">
      <span className="font-medium text-slate-700">One-line description (optional)</span>
      {h('input', { className: field, value: tagline, maxLength: 200, placeholder: 'e.g. Daily sales from 3 stores, cleaned and summarised by city',
        onChange: (e) => setTagline(e.target.value) })}
    </label>,
    error && <p key="error" className="text-sm text-red-600">{error}</p>,
    saved && <p key="saved" className="text-sm text-emerald-700">Saved.</p>,
    <button key="go" type="submit" disabled={busy || !name.trim()}
      className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
      {busy ? 'Saving…' : firstTime ? 'Start the project' : 'Save'}
    </button>,
  )
}
