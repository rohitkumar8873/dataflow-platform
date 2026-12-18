import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, Columns3, Database, Eye, FolderTree, RefreshCw, Search, Table } from 'lucide-react'
import { listCatalogs, listColumns, listSchemas, listTables } from '../../services/sqlEditorService'
import { fullName } from '../../utils/sqlEditor'

// Every catalog the Databricks login can read, loaded one level at a time as you open it.
// Clicking a name puts it into the editor; whatever is loaded also feeds the editor's autocomplete.

function Row({ depth, open, onToggle, icon: Icon, label, hint, onInsert, title }) {
  return (
    <div className="group flex items-center gap-1 rounded px-1 py-0.5 hover:bg-slate-100" style={{ paddingLeft: depth * 12 + 4 }}>
      {onToggle ? (
        <button type="button" onClick={onToggle} aria-label={`${open ? 'Close' : 'Open'} ${label}`} className="text-slate-400">
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>
      ) : (
        <span className="w-3.5" />
      )}
      <Icon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
      <button type="button" onClick={onInsert} title={title}
        className="min-w-0 truncate text-left text-xs text-slate-700 hover:text-indigo-700">
        {label}
      </button>
      {hint && <span className="ml-auto shrink-0 pl-2 font-mono text-[10px] text-slate-400">{hint}</span>}
    </div>
  )
}

export default function CatalogBrowser({ onInsert, onSchemaChange, defaultCatalog }) {
  const [catalogs, setCatalogs] = useState(null)
  const [schemas, setSchemas] = useState({})
  const [tables, setTables] = useState({})
  const [columns, setColumns] = useState({})
  const [open, setOpen] = useState({})
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')
  const [reloads, setReloads] = useState(0)

  useEffect(() => {
    let cancelled = false
    listCatalogs()
      .then((list) => !cancelled && (setCatalogs(list), setError('')))
      .catch((e) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [reloads])

  // Autocomplete gets { catalog: { schema: { table: [columns] } } } for everything loaded so far
  useEffect(() => {
    const tree = {}
    for (const [key, list] of Object.entries(tables)) {
      const [c, s] = JSON.parse(key)
      tree[c] ??= {}
      tree[c][s] = Object.fromEntries(list.map((t) => [t.name, (columns[JSON.stringify([c, s, t.name])] ?? []).map((col) => col.name)]))
    }
    onSchemaChange?.(tree)
  }, [tables, columns, onSchemaChange])

  const load = async (key, loader, store) => {
    try {
      const data = await loader()
      store((prev) => ({ ...prev, [key]: data }))
    } catch (e) {
      setError(e.message)
    }
  }
  const toggle = (key, needs, loader, store) => () => {
    const isOpen = !open[key]
    setOpen((prev) => ({ ...prev, [key]: isOpen }))
    if (isOpen && !needs) load(key, loader, store)
  }

  const q = filter.trim().toLowerCase()
  const matches = (name) => !q || name.toLowerCase().includes(q)

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
        <p className="flex items-center gap-1 text-xs font-semibold text-slate-600">
          <FolderTree className="h-3.5 w-3.5" aria-hidden="true" /> Catalogs
        </p>
        <button type="button" onClick={() => { setCatalogs(null); setSchemas({}); setTables({}); setColumns({}); setReloads((n) => n + 1) }}
          aria-label="Reload catalogs" className="text-slate-400 hover:text-slate-700">
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>
      <label className="relative mx-2 my-2 block">
        <Search className="absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter opened items"
          aria-label="Filter catalogs" className="w-full rounded border border-slate-200 py-1 pl-7 pr-2 text-xs" />
      </label>
      <div className="min-h-0 flex-1 overflow-auto px-1 pb-2">
        {error && <p className="px-2 text-xs text-red-600">{error}</p>}
        {!catalogs && !error && <p className="px-2 text-xs text-slate-500">Loading catalogs…</p>}
        {catalogs?.map((c) => {
          const cKey = JSON.stringify([c])
          return (
            <div key={c}>
              <Row depth={0} icon={Database} label={c} open={open[cKey]} hint={c === defaultCatalog ? 'project' : ''}
                onToggle={toggle(cKey, schemas[cKey], () => listSchemas(c), setSchemas)}
                onInsert={() => onInsert(fullName(c))} title="Insert into the query" />
              {open[cKey] && !schemas[cKey] && <p className="pl-8 text-[11px] text-slate-400">Loading…</p>}
              {open[cKey] && schemas[cKey]?.map((s) => {
                const sKey = JSON.stringify([c, s])
                return (
                  <div key={s}>
                    <Row depth={1} icon={FolderTree} label={s} open={open[sKey]}
                      onToggle={toggle(sKey, tables[sKey], () => listTables(c, s), setTables)}
                      onInsert={() => onInsert(fullName(c, s))} title="Insert into the query" />
                    {open[sKey] && !tables[sKey] && <p className="pl-12 text-[11px] text-slate-400">Loading…</p>}
                    {open[sKey] && tables[sKey]?.length === 0 && <p className="pl-12 text-[11px] text-slate-400">No tables</p>}
                    {open[sKey] && tables[sKey]?.filter((t) => matches(t.name)).map((t) => {
                      const tKey = JSON.stringify([c, s, t.name])
                      return (
                        <div key={t.name}>
                          <Row depth={2} icon={t.kind === 'view' ? Eye : Table} label={t.name} open={open[tKey]}
                            onToggle={toggle(tKey, columns[tKey], () => listColumns(c, s, t.name), setColumns)}
                            onInsert={() => onInsert(fullName(c, s, t.name))} title={`Insert ${c}.${s}.${t.name}`} />
                          {open[tKey] && columns[tKey]?.map((col) => (
                            <Row key={col.name} depth={3} icon={Columns3} label={col.name} hint={col.type}
                              onInsert={() => onInsert(fullName(col.name))} title="Insert the column name" />
                          ))}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}
