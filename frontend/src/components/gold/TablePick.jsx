import { Choice, Dropdown } from '../ui/FormControls'

// A Silver table dropdown. Tables with saved rules that the pipeline hasn't built yet are listed but can't be picked.
export default function TablePick({ id, text, value, tables, exclude = [], onChange, placeholder = 'Choose…' }) {
  const shown = tables.filter((t) => !exclude.includes(t.name))
  return (
    <div>
      <label className="block text-sm font-medium" htmlFor={id}>
        {text}
      </label>
      <Dropdown id={id} className="w-full rounded border border-gray-300 px-3 py-2 text-sm" value={value}
        onChange={(e) => onChange(e.target.value)}>
        <Choice value="">{placeholder}</Choice>
        {shown.map((t) => (
          <Choice key={t.name} value={t.name} disabled={t.built === false}>
            {t.built === false ? `${t.name} (not built yet: run the pipeline in its catalog)` : t.name}
          </Choice>
        ))}
      </Dropdown>
    </div>
  )
}
