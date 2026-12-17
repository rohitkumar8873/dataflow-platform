import { Choice, Dropdown } from '../ui/FormControls'

// Which catalog a Silver table comes from. '' means this project's own catalog.
// Other catalogs let a Gold table read Silver tables built in another project (cross-catalog Gold).
export default function CatalogPick({ id, value, catalogs, current, onChange }) {
  const others = catalogs.filter((c) => c !== current)
  return (
    <div>
      <label className="block text-sm font-medium" htmlFor={id}>
        Catalog
      </label>
      <Dropdown
        id={id}
        className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <Choice value="">{current ? `${current} (this project)` : 'This project'}</Choice>
        {others.map((c) => (
          <Choice key={c} value={c}>
            {c}
          </Choice>
        ))}
      </Dropdown>
    </div>
  )
}
