import { Choice, Dropdown, TextField } from '../ui/FormControls'

// An editable list of small rows (derived columns, checks).
// `fields` describes each row's inputs, so the same component serves both lists.
export default function RuleListEditor({ items, fields, onChange, newItem, addLabel, emptyText }) {
  const update = (index, key, value) =>
    onChange(items.map((item, i) => (i === index ? { ...item, [key]: value } : item)))
  const remove = (index) => onChange(items.filter((_, i) => i !== index))

  return (
    <div className="space-y-2">
      {items.length === 0 && <p className="text-sm text-gray-500">{emptyText}</p>}

      {items.map((item, i) => (
        <div key={i} className="flex flex-wrap items-start gap-2">
          {fields.map((f) => (
            <div key={f.key} className={f.width}>
              {f.options ? (
                <Dropdown value={item[f.key]} onChange={(e) => update(i, f.key, e.target.value)}>
                  {f.options.map((option) => (
                    <Choice key={option} value={option}>
                      {option}
                    </Choice>
                  ))}
                </Dropdown>
              ) : (
                <TextField
                  placeholder={f.placeholder}
                  value={item[f.key]}
                  onChange={(e) => update(i, f.key, e.target.value)}
                />
              )}
            </div>
          ))}
          <button
            type="button"
            className="px-2 py-1 text-gray-400 hover:text-red-600"
            aria-label="Remove row"
            onClick={() => remove(i)}
          >
            ×
          </button>
        </div>
      ))}

      <button
        type="button"
        className="rounded border border-dashed border-gray-400 px-3 py-1 text-sm text-gray-600 hover:bg-gray-50"
        onClick={() => onChange([...items, newItem()])}
      >
        + {addLabel}
      </button>
    </div>
  )
}