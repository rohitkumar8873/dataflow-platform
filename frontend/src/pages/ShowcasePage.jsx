import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import AskPanel from '../components/showcase/AskPanel'
import CapturePanel from '../components/showcase/CapturePanel'
import ErrorsEditor from '../components/showcase/ErrorsEditor'
import ImagesPanel from '../components/showcase/ImagesPanel'
import LivePanel from '../components/showcase/LivePanel'
import PublishPanel from '../components/showcase/PublishPanel'
import SectionEditor from '../components/showcase/SectionEditor'
import SitePreview from '../components/showcase/SitePreview'
import { getRole } from '../services/authToken'
import { getDrafts, getPreview, getShowcase, saveShowcase } from '../services/showcaseService'
import { fillEmpty, isDirty } from '../utils/showcaseForm'

const card = 'space-y-4 rounded-lg border border-slate-200 bg-white p-4'
const button = 'rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50'

// Showcase: a public website about this project, written from its own metadata and your notes
export default function ShowcasePage() {
  const readOnly = getRole() === 'guest'
  const projectName = useOutletContext()?.project?.name || 'DataFlow'
  const [saved, setSaved] = useState(null)
  const [sections, setSections] = useState({})
  const [errors, setErrors] = useState([])
  const [diagrams, setDiagrams] = useState(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState('loading')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const apply = (data) => {
    setSaved(data)
    setSections(data.sections)
    setErrors(data.errors)
  }

  useEffect(() => {
    let active = true
    getShowcase()
      .then((data) => active && apply(data))
      .catch((e) => active && setError(e.message))
      .finally(() => active && setBusy(''))
    return () => {
      active = false
    }
  }, [])

  const reloadImages = () => getShowcase().then((data) => setSaved((s) => ({ ...s, images: data.images })))

  async function act(kind, work) {
    setBusy(kind)
    setError('')
    setNotice('')
    try {
      await work()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  const fill = () =>
    act('drafts', async () => {
      const out = await getDrafts()
      const merged = fillEmpty(sections, out.sections)
      setSections(merged.sections)
      setDiagrams(out.diagrams)
      setNotice(
        merged.filled
          ? `Filled ${merged.filled} empty section(s) from your project. Read them, change what you like, then Save.`
          : 'Every section already has text. Nothing was changed.',
      )
    })
  const save = () =>
    act('save', async () => {
      apply(await saveShowcase(sections, errors.filter((e) => e.problem.trim())))
      setNotice('Saved. Click Preview to see the site.')
    })
  const showPreview = () => act('preview', async () => setPreview(await getPreview()))
  const dirty = isDirty(saved, sections, errors)

  if (busy === 'loading') return <p className="text-gray-500">Loading the showcase…</p>
  if (!saved) return <p className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>

  return (
    <div className="space-y-6">
      <p className="text-gray-600">
        Turn this project into a website anyone can open: what it solves, how it works, the pipeline and data model
        diagrams, dashboards, screenshots and the problems you fixed. Fill the sections, preview, then download the site
        or deploy it to your own Vercel account.
      </p>

      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
        {!readOnly && (
          <>
            <button type="button" className={button} disabled={Boolean(busy)} onClick={fill}>
              {busy === 'drafts' ? 'Reading your project…' : '✨ Fill empty sections from my project'}
            </button>
            <button type="button" disabled={Boolean(busy) || !dirty} onClick={save}
              className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
              {busy === 'save' ? 'Saving…' : dirty ? 'Save' : 'Saved'}
            </button>
          </>
        )}
        <button type="button" className={button} disabled={Boolean(busy)} onClick={showPreview}>
          {busy === 'preview' ? 'Building…' : 'Preview site'}
        </button>
        {dirty && <span className="text-xs text-amber-700">Unsaved changes. The preview shows the saved version.</span>}
      </div>
      {notice && <p className="rounded bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {error && <p className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <section className={card}>
        <h2 className="text-lg font-semibold">1. Sections</h2>
        <p className="text-sm text-slate-600">
          Empty sections are left off the site. Start a line with &quot;- &quot; for a bullet list.
        </p>
        <SectionEditor fields={saved.fields} sections={sections} onChange={setSections} readOnly={readOnly} />
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">2. Errors faced</h2>
        <ErrorsEditor errors={errors} onChange={setErrors} readOnly={readOnly} />
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">3. Images</h2>
        {!readOnly && <CapturePanel title={projectName} images={saved.images} onChanged={reloadImages} />}
        <ImagesPanel images={saved.images} kinds={saved.image_kinds} readOnly={readOnly} onChanged={reloadImages} />
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">4. Diagrams</h2>
        <p className="text-sm text-slate-600">
          Drawn from your saved configs every time the site is built, so they stay current: the pipeline flow (from
          Lineage) and the data model (Silver and Gold tables with their joins).
        </p>
        {diagrams ? (
          <div className="grid gap-3 md:grid-cols-2">
            {[['Pipeline flow', diagrams.pipeline], ['Data model', diagrams.model]].map(([title, code]) => (
              <details key={title} className="rounded border border-slate-200 p-2 text-xs">
                <summary className="cursor-pointer font-medium">{title} (Mermaid)</summary>
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap">{code || 'Nothing saved yet.'}</pre>
              </details>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Click Fill empty sections or Preview site to see them.</p>
        )}
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">5. Ask the data (AI on the site)</h2>
        <AskPanel readOnly={readOnly} />
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">6. Live dashboards (update after every run)</h2>
        <LivePanel readOnly={readOnly} />
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">7. Publish</h2>
        <PublishPanel readOnly={readOnly} dirty={dirty} />
      </section>

      {preview && (
        <section className={card}>
          <h2 className="text-lg font-semibold">Preview</h2>
          <SitePreview html={preview} />
        </section>
      )}
    </div>
  )
}
