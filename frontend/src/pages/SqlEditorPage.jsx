import { useCallback, useEffect, useRef, useState } from 'react'
import { BookMarked, CircleAlert, CircleCheck, CircleDashed, History, LoaderCircle, Play, Plus, Save, Trash2, WandSparkles, X } from 'lucide-react'
import CatalogBrowser from '../components/sql/CatalogBrowser'
import ResultsGrid from '../components/sql/ResultsGrid'
import SqlEditor from '../components/sql/SqlEditor'
import { deleteSavedQuery, formatSql, listSavedQueries, runSql, saveQuery, splitSql } from '../services/sqlEditorService'
import { getRole } from '../services/authToken'
import { getCatalog } from '../services/catalogChoice'
import { addHistory, loadHistory, loadTabs, newTab, storeTabs } from '../utils/sqlEditor'

const BUTTON = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50'
const when = (iso) => new Date(iso).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })

function SidePanel({ title, onClose, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
        <p className="text-xs font-semibold text-slate-600">{title}</p>
        <button type="button" onClick={onClose} aria-label={`Close ${title}`} className="text-slate-400 hover:text-slate-700">
          <X className="h-4 w-4" />
        </button>
      </div>
      <ul className="max-h-64 divide-y divide-slate-100 overflow-auto">{children}</ul>
    </div>
  )
}

const STATUS_ICON = {
  pending: <CircleDashed className="h-3.5 w-3.5 text-slate-400" />,
  running: <LoaderCircle className="h-3.5 w-3.5 animate-spin text-indigo-600" />,
  done: <CircleCheck className="h-3.5 w-3.5 text-emerald-600" />,
  error: <CircleAlert className="h-3.5 w-3.5 text-red-600" />,
  skipped: <CircleDashed className="h-3.5 w-3.5 text-slate-300" />,
}
const runLabel = (r) => ({
  pending: 'waiting', running: 'running…', done: `${r.result?.row_count} rows`, error: 'failed', skipped: 'not run',
}[r.status])

// One result tab per statement when Run covers several, like the Databricks SQL editor
function StatementTabs({ runs, active, onPick }) {
  return (
    <div className="flex flex-wrap gap-1" role="tablist" aria-label="Statement results">
      {runs.map((r, i) => (
        <button key={i} type="button" role="tab" aria-selected={i === active} onClick={() => onPick(i)} title={r.sql}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
            i === active ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
          {STATUS_ICON[r.status]} Result {i + 1} <span className="text-slate-400">· {runLabel(r)}</span>
        </button>
      ))}
    </div>
  )
}

export default function SqlEditorPage() {
  const [tabs, setTabs] = useState(loadTabs)
  const [results, setResults] = useState({}) // tab id -> { error } or { runs: [{ sql, line, status, result|error }], active }
  const [running, setRunning] = useState(null)
  const [schema, setSchema] = useState({})
  const [panel, setPanel] = useState('') // '', 'saved' or 'history'
  const [saved, setSaved] = useState(null)
  const [history, setHistory] = useState(loadHistory)
  const [naming, setNaming] = useState(null) // the name being typed for Save
  const [note, setNote] = useState('')
  const editor = useRef(null)
  const project = getCatalog() || 'dataflow'
  const tab = tabs.list.find((t) => t.id === tabs.active) ?? tabs.list[0]
  const outcome = results[tab.id]
  const shown = outcome?.runs ? outcome.runs[outcome.active] : outcome

  useEffect(() => storeTabs(tabs), [tabs])
  const onSchemaChange = useCallback((tree) => setSchema(tree), [])

  const updateTab = (changes) => setTabs((t) => ({ ...t, list: t.list.map((x) => (x.id === tab.id ? { ...x, ...changes } : x)) }))
  const addTab = (sql, title, savedName = null) => {
    const created = { ...newTab(tabs.list.length + 1, sql ?? ''), ...(title ? { title } : {}), savedName }
    setTabs((t) => ({ list: [...t.list, created], active: created.id }))
  }
  const closeTab = (id) => {
    setTabs((t) => {
      const list = t.list.filter((x) => x.id !== id)
      if (!list.length) list.push(newTab(1, ''))
      return { list, active: t.active === id ? list[list.length - 1].id : t.active }
    })
  }

  const run = async (text) => {
    const sql = (text ?? editor.current?.runText() ?? tab.sql).trim()
    if (!sql || running) return
    const id = tab.id
    const put = (outcome) => setResults((r) => ({ ...r, [id]: outcome }))
    setRunning(id)
    setNote('')
    put({})
    try {
      let statements
      try {
        statements = await splitSql(sql) // every statement is checked before any of them runs
      } catch (e) {
        put({ error: e.message })
        setHistory(addHistory({ sql, at: new Date().toISOString(), ok: false }))
        return
      }
      const runs = statements.map((s) => ({ ...s, status: 'pending' }))
      const show = (active) => put({ runs: runs.map((r) => ({ ...r })), active })
      for (let i = 0; i < runs.length; i += 1) {
        runs[i].status = 'running'
        show(i)
        try {
          runs[i].result = await runSql(runs[i].sql)
          runs[i].status = 'done'
          setHistory(addHistory({ sql: runs[i].sql, at: new Date().toISOString(), rows: runs[i].result.row_count, ok: true }))
        } catch (e) {
          runs[i].error = runs.length > 1 ? `Statement ${i + 1} (line ${runs[i].line}): ${e.message}` : e.message
          runs[i].status = 'error'
          runs.slice(i + 1).forEach((r) => { r.status = 'skipped' })
          setHistory(addHistory({ sql: runs[i].sql, at: new Date().toISOString(), ok: false }))
          show(i)
          return
        }
      }
      show(runs.length - 1)
    } finally {
      setRunning(null)
    }
  }
  const pickRun = (active) => setResults((r) => ({ ...r, [tab.id]: { ...r[tab.id], active } }))

  const tidy = async () => {
    try {
      updateTab({ sql: await formatSql(tab.sql) })
    } catch (e) {
      setResults((r) => ({ ...r, [tab.id]: { error: e.message } }))
    }
  }

  const openSaved = async () => {
    setPanel(panel === 'saved' ? '' : 'saved')
    try {
      setSaved(await listSavedQueries())
    } catch (e) {
      setNote(e.message)
    }
  }
  const save = async (e) => {
    e.preventDefault()
    const name = naming.trim()
    try {
      await saveQuery(name, tab.sql)
      updateTab({ title: name, savedName: name })
      setNaming(null)
      setNote(`Saved as "${name}".`)
      if (panel === 'saved') setSaved(await listSavedQueries())
    } catch (err) {
      setNote(err.message)
    }
  }
  const removeSaved = async (name) => {
    try {
      await deleteSavedQuery(name)
      setSaved(await listSavedQueries())
    } catch (e) {
      setNote(e.message)
    }
  }

  if (getRole() === 'guest') {
    return (
      <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        The SQL Editor can read every catalog, so it needs the admin login. Guests can explore the data on the
        Dashboard Builder and AI Data Assistant pages.
      </p>
    )
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="h-[calc(100vh-11rem)] min-h-[24rem] overflow-hidden rounded-xl border border-slate-200 bg-white lg:sticky lg:top-4">
        <CatalogBrowser onInsert={(text) => editor.current?.insert(text)} onSchemaChange={onSchemaChange} defaultCatalog={project} />
      </aside>

      <section className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-end gap-1 border-b border-slate-200" role="tablist">
          {tabs.list.map((t) => (
            <div key={t.id} className={`flex items-center gap-1 rounded-t-lg border border-b-0 px-3 py-1.5 text-sm ${
              t.id === tab.id ? 'border-slate-200 bg-white font-medium text-slate-900' : 'border-transparent text-slate-500'}`}>
              <button type="button" role="tab" aria-selected={t.id === tab.id} onClick={() => setTabs((x) => ({ ...x, active: t.id }))}>
                {t.title}
              </button>
              <button type="button" onClick={() => closeTab(t.id)} aria-label={`Close ${t.title}`} className="text-slate-400 hover:text-slate-700">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => addTab('')} aria-label="New query tab" className="mb-1 ml-1 text-slate-500 hover:text-indigo-700">
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => run()} disabled={Boolean(running)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
            <Play className="h-4 w-4" /> {running === tab.id ? 'Running…' : 'Run'}
          </button>
          <span className="text-xs text-slate-500">Ctrl/Cmd + Enter · runs every statement in order, or only the selection if you select text</span>
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" onClick={tidy} className={BUTTON}><WandSparkles className="h-4 w-4" /> Format</button>
            <button type="button" onClick={() => setNaming(tab.savedName ?? '')} className={BUTTON}><Save className="h-4 w-4" /> Save</button>
            <button type="button" onClick={openSaved} className={BUTTON}><BookMarked className="h-4 w-4" /> Saved queries</button>
            <button type="button" onClick={() => setPanel(panel === 'history' ? '' : 'history')} className={BUTTON}>
              <History className="h-4 w-4" /> History
            </button>
          </div>
        </div>

        {naming !== null && (
          <form onSubmit={save} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
            <input autoFocus value={naming} onChange={(e) => setNaming(e.target.value)} placeholder="Query name"
              aria-label="Query name" className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-sm" />
            <button type="submit" disabled={!naming.trim()} className={BUTTON}>Save query</button>
            <button type="button" onClick={() => setNaming(null)} className="text-sm text-slate-500">Cancel</button>
          </form>
        )}
        {note && <p className="text-xs text-slate-600">{note}</p>}

        {panel === 'saved' && (
          <SidePanel title="Saved queries" onClose={() => setPanel('')}>
            {!saved && <li className="p-3 text-xs text-slate-500">Loading…</li>}
            {saved?.length === 0 && <li className="p-3 text-xs text-slate-500">Nothing saved yet. Use Save to keep a query.</li>}
            {saved?.map((q) => (
              <li key={q.name} className="flex items-center gap-2 px-3 py-2">
                <button type="button" onClick={() => { addTab(q.sql, q.name, q.name); setPanel('') }} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm text-slate-800">{q.name}</span>
                  <span className="block truncate font-mono text-[11px] text-slate-400">{q.sql}</span>
                </button>
                <button type="button" onClick={() => removeSaved(q.name)} aria-label={`Delete ${q.name}`} className="text-slate-400 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </SidePanel>
        )}
        {panel === 'history' && (
          <SidePanel title="History (this browser, last 20 runs)" onClose={() => setPanel('')}>
            {history.length === 0 && <li className="p-3 text-xs text-slate-500">No runs yet.</li>}
            {history.map((h, i) => (
              <li key={i}>
                <button type="button" onClick={() => { addTab(h.sql, `History ${i + 1}`); setPanel('') }} className="w-full px-3 py-2 text-left hover:bg-slate-50">
                  <span className="block truncate font-mono text-xs text-slate-700">{h.sql}</span>
                  <span className={`text-[11px] ${h.ok ? 'text-slate-400' : 'text-red-500'}`}>
                    {when(h.at)} · {h.ok ? `${h.rows} rows` : 'failed'}
                  </span>
                </button>
              </li>
            ))}
          </SidePanel>
        )}

        <SqlEditor key={tab.id} ref={editor} value={tab.sql} onChange={(sql) => updateTab({ sql })} onRun={run}
          schema={schema} defaultSchema={undefined} />
        <p className="text-xs text-slate-500">
          Read-only: SELECT, WITH, UNION and VALUES over any catalog you can read. Write <code>catalog.schema.table</code>
          {' '}(or <code>schema.table</code> for the {project} catalog). Separate statements with <code>;</code> to run up to 20 in
          one go, each with its own result. Up to 1,000 rows come back per statement; a statement stops after 2 minutes.
        </p>

        {outcome?.runs?.length > 1 && <StatementTabs runs={outcome.runs} active={outcome.active} onPick={pickRun} />}
        {running === tab.id && shown?.status !== 'done' && (
          <p className="text-sm text-slate-500">
            {outcome?.runs?.length > 1 ? `Running statement ${outcome.active + 1} of ${outcome.runs.length}… ` : 'Running… '}
            the SQL warehouse may take a minute to start.
          </p>
        )}
        {shown?.status === 'skipped' && <p className="text-sm text-slate-500">Not run, because an earlier statement failed.</p>}
        {shown?.error && (
          <pre className="whitespace-pre-wrap rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{shown.error}</pre>
        )}
        {shown?.result && <ResultsGrid key={`${tab.id}-${outcome.active ?? 0}-${shown.result.elapsed_ms}`} result={shown.result} />}
      </section>
    </div>
  )
}
