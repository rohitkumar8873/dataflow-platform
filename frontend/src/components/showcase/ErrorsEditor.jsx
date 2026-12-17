import { TextField } from '../ui/FormControls'
import { emptyError } from '../../utils/showcaseForm'

const field = 'w-full rounded border border-slate-300 px-3 py-2 text-sm'

// "Errors faced": problem, cause and fix. Shown on the site as an expandable list.
export default function ErrorsEditor({ errors, onChange, readOnly }) {
  const set = (i, changes) => onChange(errors.map((e, n) => (n === i ? { ...e, ...changes } : e)))
  return (
    <div className="space-y-3">
      {errors.length === 0 && <p className="text-sm text-slate-500">No errors listed yet.</p>}
      {errors.map((e, i) => (
        <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-3 md:grid-cols-[1fr_1fr_1fr_auto]">
          <TextField aria-label={`Problem ${i + 1}`} className={field} placeholder="Problem, e.g. Pipeline failed on dates"
            value={e.problem} maxLength={600} readOnly={readOnly} onChange={(ev) => set(i, { problem: ev.target.value })} />
          <TextField aria-label={`Cause ${i + 1}`} className={field} placeholder="Cause (optional)"
            value={e.cause} maxLength={600} readOnly={readOnly} onChange={(ev) => set(i, { cause: ev.target.value })} />
          <TextField aria-label={`Fix ${i + 1}`} className={field} placeholder="Fix"
            value={e.fix} maxLength={600} readOnly={readOnly} onChange={(ev) => set(i, { fix: ev.target.value })} />
          {!readOnly && (
            <button type="button" aria-label={`Remove error ${i + 1}`} onClick={() => onChange(errors.filter((_, n) => n !== i))}
              className="rounded px-2 text-slate-500 hover:bg-slate-100">
              ×
            </button>
          )}
        </div>
      ))}
      {!readOnly && errors.length < 20 && (
        <button type="button" onClick={() => onChange([...errors, emptyError()])} className="text-sm text-indigo-700 hover:underline">
          + Add an error you faced
        </button>
      )}
    </div>
  )
}
