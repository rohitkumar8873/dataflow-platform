import { useState } from 'react'
import Modal from '../ui/Modal'
import { validateIdentifier } from '../../utils/identifiers'

// Reusable "New catalog" / "New schema" pop-up.
// The parent passes onCreate, so the same pop-up creates either object.
function CreateObjectModal({ objectType, parentLabel, onCreate, onClose }) {
  const [name, setName] = useState('')
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState(null)

  // Validation runs on every keystroke
  const nameError = name ? validateIdentifier(name) : null
  const canSubmit = Boolean(name) && !nameError && !submitting

  async function handleSubmit(event) {
    event.preventDefault()
    if (!canSubmit) return
    setSubmitting(true)
    setServerError(null)
    try {
      await onCreate({ name: name.toLowerCase(), comment: comment.trim() || null })
      onClose()
    } catch (err) {
      setServerError(err.message) // e.g. "Schema 'x' already exists" (409)
      setSubmitting(false)
    }
  }

  return (
    <Modal title={`New ${objectType}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {parentLabel && (
          <p className="text-sm text-slate-500">
            Inside <span className="font-mono text-slate-700">{parentLabel}</span>
          </p>
        )}

        <div>
          <label htmlFor="object-name" className="block text-sm font-medium text-slate-700">
            {objectType} name
          </label>
          <input
            id="object-name"
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. sales_sandbox"
            className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 ${
              nameError ? 'border-red-300 focus:ring-red-200' : 'border-slate-300 focus:ring-indigo-200'
            }`}
          />
          {nameError ? (
            <p className="mt-1 text-xs text-red-600">{nameError}</p>
          ) : (
            name && (
              <p className="mt-1 text-xs text-slate-500">
                Will be created as <span className="font-mono">{name.toLowerCase()}</span>
              </p>
            )
          )}
        </div>

        <div>
          <label htmlFor="object-comment" className="block text-sm font-medium text-slate-700">
            Description <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <textarea
            id="object-comment"
            rows={2}
            maxLength={255}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-200"
          />
        </div>

        {serverError && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{serverError}</div>}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting ? 'Creating...' : `Create ${objectType.toLowerCase()}`}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default CreateObjectModal
