import SqlBox from '../components/rules/SqlBox'
import RunPipelineButton from '../components/pipeline/RunPipelineButton'
import { useEffect, useState } from 'react'
import GoldPreview from '../components/gold/GoldPreview'
import RuleListEditor from '../components/silver/RuleListEditor'
import { Choice, Dropdown, TextField } from '../components/ui/FormControls'
import {
  deleteGoldTable, getGoldDeleteCheck, getGoldOptions, getSilverTables, listGoldTables, previewGold, saveGoldTable,
} from '../services/goldService'
import DeleteConfigPanel from '../components/ui/DeleteConfigPanel'
import { getRole } from '../services/authToken'
import { configFromForm, emptyForm, emptyMeasure, formFromConfig } from '../utils/goldRules'
import { suggestGold } from '../services/aiSuggestService'
import { useOutletContext } from 'react-router-dom'
import CatalogPick from '../components/gold/CatalogPick'
import JoinRows from '../components/gold/JoinRows'
import TablePick from '../components/gold/TablePick'
import { fetchCatalogNames } from '../services/catalogList'
import { getCatalog } from '../services/catalogChoice'

const field = 'w-full rounded border border-gray-300 px-3 py-2 text-sm'
const card = 'space-y-4 rounded-lg border bg-white p-4'
const label = 'block text-sm font-medium'

// A labelled dropdown of plain string values
function Pick({ id, text, value, values, onChange, placeholder }) {
  return (
    <div>
      <label className={label} htmlFor={id}>
        {text}
      </label>
      <Dropdown id={id} className={field} value={value} onChange={(e) => onChange(e.target.value)}>
        {placeholder && <Choice value="">{placeholder}</Choice>}
        {values.map((v) => (
          <Choice key={v} value={v}>
            {v}
          </Choice>
        ))}
      </Dropdown>
    </div>
  )
}

export default function GoldPage() {
  const [tables, setTables] = useState([]) // Silver tables with their columns
  const [saved, setSaved] = useState([]) // saved Gold configs
  const [options, setOptions] = useState(null)
  const [form, setForm] = useState(emptyForm())
  const [busy, setBusy] = useState('loading') // '' | 'loading' | 'preview' | 'save'
  const [result, setResult] = useState(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [suggestedSql, setSuggestedSql] = useState('')
  const [catalogs, setCatalogs] = useState([]) // other catalogs a Gold table can read Silver tables from
  const [otherTables, setOtherTables] = useState({}) // catalog -> its Silver tables, loaded when picked
  const current = useOutletContext()?.project?.catalog || getCatalog()
  const isGuest = getRole() === 'guest'

  const loadSaved = () => listGoldTables().then(setSaved)

  // Once: Silver tables, saved Gold tables and the allowed functions
  useEffect(() => {
    Promise.all([getSilverTables(), listGoldTables(), getGoldOptions()])
      .then(([silver, gold, opts]) => {
        setTables(silver)
        setSaved(gold)
        setOptions(opts)
      })
      .catch((e) => setError(e.message))
      .finally(() => setBusy(''))
  }, [])

  // Catalogs you can read, for cross-catalog Gold. Guests stay in the demo catalog.
  useEffect(() => {
    if (isGuest) return undefined
    let active = true
    fetchCatalogNames()
      .then((names) => active && setCatalogs(names))
      .catch(() => {}) // without the list, only this project's catalog is offered
    return () => {
      active = false
    }
  }, [isGuest])

  // Silver tables of a catalog: '' is this project's, others load once when first picked
  const tablesIn = (catalog) => (catalog ? otherTables[catalog] || [] : tables)
  const loadCatalog = (catalog) => {
    if (!catalog || otherTables[catalog]) return
    getSilverTables(catalog)
      .then((list) => setOtherTables((all) => ({ ...all, [catalog]: list })))
      .catch((e) => setError(`Could not read Silver tables in ${catalog}: ${e.message}`))
  }
  const columnsOf = (name, catalog = '') =>
    tablesIn(catalog).find((t) => t.name === name)?.columns.map((c) => c.name) || []
  // AI suggestion for the chosen base table: fills the form only. Nothing is saved.
  async function suggestWithAi() {
    setBusy('ai')
    setError('')
    setNotice('')
    try {
      const suggestion = await suggestGold(form.base)
      const name = [form.base, 'by', ...(suggestion.config.group_by || [])].join('_').slice(0, 60)
      setForm(formFromConfig(name, suggestion.config))
      setSuggestedSql(suggestion.sql || '')
      setResult(null)
      setNotice(`AI suggestion loaded. ${suggestion.explanation} Check the name, click Dry run, then Save. Nothing is saved yet.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const baseColumns = columnsOf(form.base, form.baseCatalog)
  const joinColumns = form.joins.flatMap((j) => columnsOf(j.source, j.catalog))
  const anyOtherCatalog = Boolean(form.baseCatalog || form.joins.some((j) => j.catalog))
  const crossCatalog = catalogs.some((c) => c !== current) || anyOtherCatalog
  // Every column the Gold table can use (base table first, like the backend)
  const allColumns = [...new Set([...baseColumns, ...joinColumns])].filter((c) => !c.startsWith('_'))

  // Any edit makes the last dry run out of date
  const update = (changes) => {
    setForm((current) => ({ ...current, ...changes }))
    setResult(null)
    setNotice('')
  }
  // Joins change the columns on offer, so group-by and measures start again
  const updateJoins = (joins) => {
    const shapeChanged = joins.length !== form.joins.length || joins.some((j, i) => j.source !== form.joins[i]?.source)
    update(shapeChanged ? { joins, groupBy: [], measures: [] } : { joins })
  }
  // Read the Silver lists again, e.g. after running the pipeline in another catalog
  const reloadTables = () => {
    setOtherTables({})
    getSilverTables()
      .then(setTables)
      .catch((e) => setError(e.message))
    for (const catalog of new Set([form.baseCatalog, ...form.joins.map((j) => j.catalog)].filter(Boolean))) {
      getSilverTables(catalog)
        .then((list) => setOtherTables((all) => ({ ...all, [catalog]: list })))
        .catch((e) => setError(`Could not read Silver tables in ${catalog}: ${e.message}`))
    }
  }

  const toggleGroupBy = (column) =>
    update({
      groupBy: form.groupBy.includes(column) ? form.groupBy.filter((c) => c !== column) : [...form.groupBy, column],
    })

  const openSaved = (name) => {
    const item = saved.find((s) => s.gold_name === name)
    setError('')
    const next = item ? formFromConfig(item.gold_name, item.config) : emptyForm()
    loadCatalog(next.baseCatalog)
    next.joins.forEach((j) => loadCatalog(j.catalog))
    update(next)
  }

  const run = async (kind) => {
    setBusy(kind)
    setError('')
    setNotice('')
    try {
      const config = configFromForm(form)
      if (kind === 'preview') {
        setResult(await previewGold(config))
      } else {
        const out = await saveGoldTable(form.name.trim(), config)
        setResult(out.preview)
        const notes = (out.notes || []).join(' ')
        setNotice(`Saved as ${out.target_table}. Click Run pipeline to build it.${notes ? ` ${notes}` : ''}`)
        loadSaved()
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  if (busy === 'loading') return <p className="text-gray-500">Loading Silver tables…</p>

  return (
    <div className="space-y-6">
      <p className="text-gray-600">
        Build a business summary from Silver tables: pick a table, optionally join another, choose how to group and
        what to calculate, dry-run it, then save. The pipeline builds the Gold table from the saved config.
      </p>

      {tables.length === 0 && !error && (
        <p className="rounded bg-yellow-50 p-3 text-sm text-yellow-800">
          No Silver tables yet. Save Silver rules and run the pipeline first.
        </p>
      )}

      <section className={card}>
        <h2 className="text-lg font-semibold">1. Gold table</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Pick
            id="gold-open"
            text="Open a saved Gold table"
            value={saved.some((s) => s.gold_name === form.name) ? form.name : ''}
            values={saved.map((s) => s.gold_name)}
            placeholder="New Gold table…"
            onChange={openSaved}
          />
          <div>
            <label className={label} htmlFor="gold-name">
              Name
            </label>
            <TextField
              id="gold-name"
              className={field}
              placeholder="e.g. sales_by_city"
              value={form.name}
              onChange={(e) => update({ name: e.target.value })}
            />
            <p className="mt-1 text-xs text-gray-500">Letters, numbers and _ only. Saving an existing name updates it.</p>
          </div>
        </div>
        {saved.some((s) => s.gold_name === form.name) && getRole() !== 'guest' && (
          <DeleteConfigPanel
            key={form.name}
            name={form.name}
            buttonText="Delete Gold table…"
            title="Delete the Gold table"
            load={getGoldDeleteCheck}
            remove={deleteGoldTable}
            describe={(c) => [
              <>The saved definition of <code>{c.gold_name}</code>. The Silver tables it reads stay.</>,
              <>The table <code>{c.gold_table}</code>, the next time the pipeline runs.</>,
            ]}
            onDeleted={(out) => {
              update(emptyForm())
              loadSaved()
              setNotice(`Gold table ${out.gold_name} deleted. ${out.note}`)
            }}
          />
        )}
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">2. Data</h2>
          <button type="button" onClick={suggestWithAi} disabled={!form.base || Boolean(form.baseCatalog) || Boolean(busy)} title={form.baseCatalog ? 'AI suggestions work on this project\'s own Silver tables' : undefined} className="rounded-md border border-violet-300 bg-violet-50 px-3 py-2 text-sm font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-50">
            {busy === 'ai' ? 'Asking the AI…' : '✨ Suggest with AI'}
          </button>
        </div>
        <div className={crossCatalog ? 'grid gap-4 md:grid-cols-2' : ''}>
          {crossCatalog && (
            <CatalogPick
              id="gold-base-catalog"
              value={form.baseCatalog}
              catalogs={catalogs}
              current={current}
              onChange={(baseCatalog) => {
                loadCatalog(baseCatalog)
                update({ baseCatalog, base: '', groupBy: [], measures: [] })
              }}
            />
          )}
          <TablePick
            id="gold-base"
            text="Base Silver table"
            value={form.base}
            tables={tablesIn(form.baseCatalog)}
            placeholder="Choose a Silver table…"
            onChange={(base) => update({ base, joins: [], groupBy: [], measures: [] })}
          />
        </div>
        <p className="text-xs text-slate-500">
          Don&apos;t see a table? Save its Silver rules and run the pipeline in its catalog, then{' '}
          <button type="button" onClick={reloadTables} className="text-indigo-700 hover:underline">
            reload the table lists
          </button>
          .
        </p>
        {anyOtherCatalog && (
          <p className="rounded bg-sky-50 p-2 text-xs text-sky-800">
            Cross-catalog: this Gold table reads Silver tables from another catalog. The pipeline needs read access
            there, and that catalog's Silver table can't be deleted while this Gold table uses it.
          </p>
        )}
        {!result?.sql && suggestedSql && (
          <details open className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
            <summary className="cursor-pointer font-medium text-slate-700">
              {result?.sql ? 'SQL from the last dry run' : 'SQL for the AI suggestion'} (read-only: this is what the pipeline runs)
            </summary>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-slate-700">{result?.sql || suggestedSql}</pre>
          </details>
        )}
        <JoinRows
          form={form}
          catalogs={catalogs}
          current={current}
          crossCatalog={crossCatalog}
          tablesIn={tablesIn}
          columnsOf={columnsOf}
          loadCatalog={loadCatalog}
          joinTypes={options?.join_types || ['left', 'inner']}
          onChange={updateJoins}
        />
      </section>

      {form.base && options && (
        <>
          <section className={card}>
            <h2 className="text-lg font-semibold">Custom SQL (optional)</h2>
            <p className="text-xs text-gray-500">
              Your own SELECT over Silver tables. When filled, it replaces Group by, Measures and Filter below, e.g. SELECT category,
              SUM(stock) AS total_stock FROM dataflow.silver.products GROUP BY category.
            </p>
            <SqlBox
              value={form.customSql}
              onChange={(e) => update({ customSql: e.target.value })}
              placeholder="SELECT ... FROM dataflow.silver.your_table"
            />
          </section>

          <section className={card}>
            <h2 className="text-lg font-semibold">3. Group by</h2>
            <p className="text-xs text-gray-500">One Gold row per combination of these columns. Click to select.</p>
            <div className="flex flex-wrap gap-2">
              {allColumns.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`rounded-full border px-3 py-1 text-sm ${
                    form.groupBy.includes(c)
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                  }`}
                  onClick={() => toggleGroupBy(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </section>

          <section className={card}>
            <h2 className="text-lg font-semibold">4. Measures</h2>
            <p className="text-xs text-gray-500">
              What to calculate per group. sum and avg need a number column; count_distinct counts unique values.
            </p>
            <RuleListEditor
              items={form.measures}
              fields={[
                { key: 'name', placeholder: 'result_name', width: 'w-48' },
                { key: 'func', options: options.functions, width: 'w-40' },
                { key: 'column', options: allColumns, width: 'w-48' },
              ]}
              onChange={(measures) => update({ measures })}
              newItem={() => emptyMeasure(allColumns[0])}
              addLabel="Add measure"
              emptyText="No measures yet. Add at least one."
            />
          </section>

          <section className={card}>
            <h2 className="text-lg font-semibold">5. Filter</h2>
            <TextField
              className={field}
              placeholder="Optional, e.g. status = 'DELIVERED' (applied before grouping)"
              value={form.filter}
              onChange={(e) => update({ filter: e.target.value })}
            />
          </section>

          <div className="flex items-center gap-3">
            <button
              type="button"
              className="rounded border border-indigo-600 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
              disabled={!!busy}
              onClick={() => run('preview')}
            >
              {busy === 'preview' ? 'Running dry run…' : 'Dry run'}
            </button>
            <button
              type="button"
              className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              disabled={!!busy || !form.name.trim()}
              onClick={() => run('save')}
            >
              {busy === 'save' ? 'Checking and saving…' : 'Save Gold table'}
            </button>
            <span className="text-xs text-gray-500">Dry run writes nothing. Save needs a name and checks again first.</span>
            <RunPipelineButton />
          </div>
        </>
      )}

      {error && <p className="whitespace-pre-wrap rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded bg-green-50 p-3 text-sm text-green-700">{notice}</p>}

      {result && (
        <section className={card}>
          <h2 className="text-lg font-semibold">Dry run result</h2>
          <GoldPreview result={result} />
        </section>
      )}
    </div>
  )
}