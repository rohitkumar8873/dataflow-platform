// One text box per website section. Lines starting with "- " become bullet lists on the site.
export default function SectionEditor({ fields, sections, onChange, readOnly }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {fields.map((f) => (
        <div key={f.key}>
          <label htmlFor={`sc-${f.key}`} className="block text-sm font-medium text-slate-800">
            {f.title}
          </label>
          <p className="text-xs text-slate-500">{f.hint}</p>
          <textarea
            id={`sc-${f.key}`}
            rows={f.key === 'agenda' ? 3 : 5}
            maxLength={4000}
            readOnly={readOnly}
            value={sections[f.key] || ''}
            onChange={(e) => onChange({ ...sections, [f.key]: e.target.value })}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            placeholder={readOnly ? '' : 'Leave empty to hide this section'}
          />
        </div>
      ))}
    </div>
  )
}
