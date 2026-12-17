import { createElement as h, useState } from 'react'
import { Choice, Dropdown, TextField } from '../ui/FormControls'
import { deleteImage, uploadImage } from '../../services/showcaseService'

const field = 'w-full rounded border border-slate-300 px-3 py-2 text-sm'

// Dashboard images, pipeline pictures and page screenshots for the site (PNG, JPG or WebP, up to 3 MB each)
export default function ImagesPanel({ images, kinds, readOnly, onChanged }) {
  const [file, setFile] = useState(null)
  const [kind, setKind] = useState('dashboard')
  const [caption, setCaption] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [inputKey, setInputKey] = useState(0)

  async function add() {
    setBusy('add')
    setError('')
    try {
      await uploadImage(file, kind, caption.trim())
      setFile(null)
      setCaption('')
      setInputKey((k) => k + 1)
      onChanged()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  async function remove(id) {
    setBusy(id)
    setError('')
    try {
      await deleteImage(id)
      onChanged()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="space-y-3">
      {!readOnly && (
        <div className="grid gap-2 md:grid-cols-[1.4fr_1fr_1.4fr_auto] md:items-end">
          <div>
            <label className="block text-sm font-medium" htmlFor="sc-image">Image</label>
            {h('input', { key: inputKey, id: 'sc-image', type: 'file', accept: '.png,.jpg,.jpeg,.webp', className: 'block w-full text-sm',
              onChange: (e) => setFile(e.target.files?.[0] || null) })}
          </div>
          <div>
            <label className="block text-sm font-medium" htmlFor="sc-kind">Shown under</label>
            <Dropdown id="sc-kind" className={field} value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.entries(kinds).map(([value, label]) => (
                <Choice key={value} value={value}>{label}</Choice>
              ))}
            </Dropdown>
          </div>
          <div>
            <label className="block text-sm font-medium" htmlFor="sc-caption">Caption</label>
            <TextField id="sc-caption" className={field} maxLength={200} placeholder="e.g. Orders by city dashboard"
              value={caption} onChange={(e) => setCaption(e.target.value)} />
          </div>
          <button type="button" disabled={!file || Boolean(busy)} onClick={add}
            className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
            {busy === 'add' ? 'Uploading…' : 'Add image'}
          </button>
        </div>
      )}
      <p className="text-xs text-slate-500">
        Add any other picture here, such as a page screenshot. Up to 12 images in total (captures included), 3 MB each.
      </p>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {images.length === 0 ? (
        <p className="text-sm text-slate-500">No images yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {images.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span>
                <span className="mr-2 rounded bg-slate-100 px-2 py-0.5 text-xs">{kinds[i.kind] || i.kind}</span>
                {i.caption || i.file}
                {i.auto_key && <span className="ml-2 text-xs text-indigo-700">captured</span>}
              </span>
              {!readOnly && (
                <button type="button" disabled={Boolean(busy)} onClick={() => remove(i.id)}
                  className="text-xs text-red-700 hover:underline disabled:opacity-50">
                  {busy === i.id ? 'Removing…' : 'Remove'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
