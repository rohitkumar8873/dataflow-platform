import CatalogPick from './CatalogPick'
import TablePick from './TablePick'
import { createElement as h } from 'react'
import { Choice, Dropdown } from '../ui/FormControls'
import { MAX_JOINS, emptyJoin, removeJoin, tableLabel } from '../../utils/goldRules'

const field = 'w-full rounded border border-gray-300 px-3 py-2 text-sm'

function Select({ id, text, value, options, onChange }) {
  return (
    <div>
      <label className="block text-sm font-medium" htmlFor={id}>{text}</label>
      <Dropdown id={id} className={field} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, label]) => (
          <Choice key={v} value={v}>{label}</Choice>
        ))}
      </Dropdown>
    </div>
  )
}

// Any number of joins (up to 5), each from any catalog. A join's key can come from the base table or an earlier join,
// e.g. orders -> customers (on customer_id) -> regions (on the customers' city).
export default function JoinRows({ form, catalogs, current, crossCatalog, tablesIn, columnsOf, loadCatalog, joinTypes, onChange }) {
  const joins = form.joins
  const set = (index, changes) => onChange(joins.map((j, i) => (i === index ? { ...j, ...changes } : j)))
  // Tables already in the query: base first, then each join
  const used = [{ name: form.base, catalog: form.baseCatalog }, ...joins.map((j) => ({ name: j.source, catalog: j.catalog }))]

  return (
    <div className="space-y-3">
      {joins.map((j, index) => {
        const number = index + 1
        const left = used[j.left_table] || used[0]
        const taken = used.filter((u, i) => i !== number && u.catalog === j.catalog).map((u) => u.name)
        return (
          <div key={index} className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-700">Join {number}</p>
              <button type="button" aria-label={`Remove join ${number}`} onClick={() => onChange(removeJoin(joins, index))}
                className="text-sm text-red-700 hover:underline">
                Remove
              </button>
            </div>
            <div className={`grid gap-3 ${crossCatalog ? 'md:grid-cols-6' : 'md:grid-cols-5'}`}>
              {crossCatalog && (
                <CatalogPick id={`gold-join-catalog-${number}`} value={j.catalog} catalogs={catalogs} current={current}
                  onChange={(catalog) => {
                    loadCatalog(catalog)
                    set(index, { catalog, source: '', right_key: '' })
                  }} />
              )}
              <TablePick id={`gold-join-${number}`} text="Join table" value={j.source} tables={tablesIn(j.catalog)}
                exclude={taken} onChange={(source) => set(index, { source, right_key: '' })} />
              <Select id={`gold-left-table-${number}`} text="Match on a column of" value={String(j.left_table)}
                options={used.slice(0, number).map((u, i) => [String(i), tableLabel(u.name, u.catalog) || 'base table'])}
                onChange={(v) => set(index, { left_table: Number(v), left_key: '' })} />
              <Select id={`gold-left-key-${number}`} text={`Key in ${tableLabel(left.name, left.catalog)}`} value={j.left_key}
                options={[['', 'Choose…'], ...columnsOf(left.name, left.catalog).map((c) => [c, c])]}
                onChange={(left_key) => set(index, { left_key })} />
              <Select id={`gold-right-key-${number}`} text={`Key in ${tableLabel(j.source, j.catalog) || 'join table'}`}
                value={j.right_key} options={[['', 'Choose…'], ...columnsOf(j.source, j.catalog).map((c) => [c, c])]}
                onChange={(right_key) => set(index, { right_key })} />
              <Select id={`gold-how-${number}`} text="Join type" value={j.how} options={joinTypes.map((t) => [t, t])}
                onChange={(how) => set(index, { how })} />
            </div>
            <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
              {h('input', { type: 'checkbox', checked: Boolean(j.ignore_case),
                onChange: (e) => set(index, { ignore_case: e.target.checked }) })}
              Match ignoring case and spaces (MUMBAI = Mumbai). Use it when the two tables write keys differently.
            </label>
          </div>
        )
      })}
      {joins.length < MAX_JOINS ? (
        <button type="button" className="text-sm text-indigo-700 hover:underline disabled:opacity-50" disabled={!form.base}
          onClick={() => onChange([...joins, emptyJoin()])}>
          + Join {joins.length ? 'another' : 'a'} Silver table
        </button>
      ) : (
        <p className="text-xs text-slate-500">Up to {MAX_JOINS} joins. For more, use Custom SQL.</p>
      )}
    </div>
  )
}
