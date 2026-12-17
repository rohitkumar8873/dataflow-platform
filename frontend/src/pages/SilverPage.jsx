import SqlBox from '../components/rules/SqlBox'
import RunPipelineButton from '../components/pipeline/RunPipelineButton'
import { useEffect, useState } from 'react'
import ColumnRulesTable from '../components/silver/ColumnRulesTable'
import PreviewResults from '../components/silver/PreviewResults'
import RuleListEditor from '../components/silver/RuleListEditor'
import { Choice, Dropdown, TextField } from '../components/ui/FormControls'
import { listBronzeSources } from '../services/bronzeService'
import {
  deleteSilverConfig, getSilverDeleteCheck, getSilverOptions, getSilverSource, previewSilver, saveSilverConfig,
} from '../services/silverService'
import DeleteConfigPanel from '../components/ui/DeleteConfigPanel'
import { getRole } from '../services/authToken'
import { configFromForm, emptyDerived, emptyExpectation, formFromConfig } from '../utils/silverRules'
import { suggestSilver } from '../services/aiSuggestService'
import { profileSource } from '../services/uploadService'

const field = 'w-full rounded border border-gray-300 px-3 py-2 text-sm'
const card = 'space-y-4 rounded-lg border bg-white p-4'

export default function SilverPage() {
  const [sources, setSources] = useState([])
  const [options, setOptions] = useState(null)
  const [source, setSource] = useState('')
  const [form, setForm] = useState(null)
  const [savedAt, setSavedAt] = useState(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState('') // '' | 'preview' | 'save'
  const [result, setResult] = useState(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [bronzeColumns, setBronzeColumns] = useState([])
  const [suggestedSql, setSuggestedSql] = useState('')

  // Once: Bronze sources for the picker + allowed option values for the editor
  useEffect(() => {
    Promise.all([listBronzeSources(), getSilverOptions()])
      .then(([bronzeSources, ruleOptions]) => {
        setSources(bronzeSources)
        setOptions(ruleOptions)
      })
      .catch((e) => setError(e.message))
  }, [])

  // Picking a source clears the old one's form and results (in the event, not in the effect)
  const chooseSource = (name) => {
    setSource(name)
    setLoading(Boolean(name))
    setError('')
    setNotice('')
    setResult(null)
    setForm(null)
  }

  // Whenever the source changes: load its Bronze columns + saved rules (if any).
  // `active` ignores a slow answer for a source the user has already switched away from.
  useEffect(() => {
    if (!source) return
    let active = true
    getSilverSource(source)
      .then((data) => {
        if (!active) return
        setForm(formFromConfig(data.bronze_columns, data.saved?.config))
        setBronzeColumns(data.bronze_columns)
        setSavedAt(data.saved?.updated_at || null)
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [source])

  // Any edit makes the last dry run out of date, so hide it
  const setFormField = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }))
    setResult(null)
    setNotice('')
  }

  // AI suggestion: fills the form like opening a saved config. Nothing is saved.
  async function suggestWithAi() {
    setBusy('ai')
    setError('')
    setNotice('')
    try {
      const suggestion = await suggestSilver(source)
      setForm(formFromConfig(bronzeColumns, suggestion.config))
      setSuggestedSql(suggestion.sql || '')
      setResult(null)
      setNotice(`AI suggestion loaded. ${suggestion.explanation} Review it, click Dry run, then Save. Nothing is saved yet.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  // File profile: rules worked out from the latest landed file (no AI). Fills the form; nothing is saved.
  async function applyProfile() {
    setBusy('profile')
    setError('')
    setNotice('')
    try {
      const profile = await profileSource(source)
      const known = new Set(bronzeColumns.map((c) => c.name))
      const config = profile.silver_config || {}
      const columns = (config.columns || []).filter((c) => known.has(c.name))
      setForm(formFromConfig(bronzeColumns, { ...config, columns }))
      setSuggestedSql('')
      setResult(null)
      setNotice(
        profile.reasons.length
          ? `Rules from the file profile (${profile.rows} rows): ${profile.reasons.join(' · ')}. Review, Dry run, then Save. Nothing is saved yet.`
          : 'The file profile found nothing to clean. Nothing is saved.',
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  // Dry run (nothing is written) or Save (the backend dry-runs again, then saves)
  const run = async (kind) => {
    setBusy(kind)
    setError('')
    setNotice('')
    try {
      const config = configFromForm(form)
      if (kind === 'preview') {
        setResult(await previewSilver(source, config))
      } else {
        const saved = await saveSilverConfig(source, config)
        setResult(saved.preview)
        setSavedAt(new Date().toISOString())
        setNotice('Saved. Click Run pipeline to rebuild the Silver tables.')
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="space-y-6">
      <p className="text-gray-600">
        Pick a Bronze source, set cleaning rules per column, dry-run them on real data, then save. The pipeline
        builds the Silver table from the saved rules.
      </p>

      <section className="space-y-2 rounded-lg border bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="block text-sm font-medium" htmlFor="silver-source">
            Source
          </label>
          <div className="flex flex-wrap gap-2">
          <button type="button" onClick={applyProfile} disabled={!source || !form || Boolean(busy)} className="rounded-md border border-sky-300 bg-sky-50 px-3 py-2 text-sm font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50">
            {busy === 'profile' ? 'Profiling the file…' : '📊 Use file profile'}
          </button>
          <button type="button" onClick={suggestWithAi} disabled={!source || !form || Boolean(busy)} className="rounded-md border border-violet-300 bg-violet-50 px-3 py-2 text-sm font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-50">
            {busy === 'ai' ? 'Asking the AI…' : '✨ Suggest with AI'}
          </button>
          </div>
        </div>
        <Dropdown id="silver-source" className={field} value={source} onChange={(e) => chooseSource(e.target.value)}>
          <Choice value="">Choose a Bronze source…</Choice>
          {sources.map((s) => (
            <Choice key={s.source_name} value={s.source_name}>
              {s.source_name}
              {s.enabled === false ? ' (disabled)' : ''}
            </Choice>
          ))}
        </Dropdown>
        {(result?.sql || suggestedSql) && (
          <details open className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
            <summary className="cursor-pointer font-medium text-slate-700">
              {result?.sql ? 'SQL from the last dry run' : 'SQL for the AI suggestion'} (read-only: this is what the pipeline runs)
            </summary>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-slate-700">{result?.sql || suggestedSql}</pre>
          </details>
        )}
        {source && !loading && form && (
          <p className="text-xs text-gray-500">
            {savedAt ? `Saved rules loaded (last saved ${new Date(savedAt).toLocaleString()})` : 'No saved rules yet'}
          </p>
        )}
        {source && !loading && form && savedAt && getRole() !== 'guest' && (
          <DeleteConfigPanel
            key={source}
            name={source}
            buttonText="Delete Silver rules…"
            title="Delete the Silver rules for"
            load={getSilverDeleteCheck}
            remove={deleteSilverConfig}
            describe={(c) => [
              <>The saved Silver rules and quality checks for <code>{c.source_name}</code>. Bronze and the landed files stay.</>,
              <>The tables <code>{c.silver_table}</code> and <code>{c.quarantine_table}</code>, the next time the pipeline runs.</>,
            ]}
            onDeleted={(out) => {
              setForm(formFromConfig(bronzeColumns, undefined))
              setSavedAt(null)
              setResult(null)
              setNotice(`Silver rules for ${out.source_name} deleted. ${out.note}`)
            }}
          />
        )}
      </section>

      {loading && <p className="text-gray-500">Loading columns…</p>}

      {form && options && (
        <>
          <section className={card}>
            <h2 className="text-lg font-semibold">Custom SQL (optional)</h2>
            <p className="text-xs text-gray-500">
              One SELECT that runs after the column rules, derived columns and row filter below, before the quality checks. Read from{' '}
              <code>source</code>, e.g. SELECT *, price * stock AS stock_value FROM source. Leave empty to skip.
            </p>
            <SqlBox
              value={form.customSql}
              onChange={(e) => setFormField('customSql', e.target.value)}
              placeholder="SELECT * FROM source"
            />
          </section>

          <section className={card}>
            <h2 className="text-lg font-semibold">1. Column rules</h2>
            <div>
              <label className="block text-sm font-medium" htmlFor="silver-keys">
                Primary key(s), comma separated
              </label>
              <TextField
                id="silver-keys"
                className={field}
                placeholder={`e.g. ${form.rules[0]?.name || 'id'}`}
                value={form.primaryKeysText}
                onChange={(e) => setFormField('primaryKeysText', e.target.value)}
              />
              <p className="mt-1 text-xs text-gray-500">
                Used to remove duplicates (newest row wins). If you rename a key column, use the new name.
              </p>
            </div>
            <ColumnRulesTable
              rules={form.rules}
              options={options}
              onChange={(rules) => setFormField('rules', rules)}
            />
          </section>

          <section className={card}>
            <h2 className="text-lg font-semibold">2. Derived columns</h2>
            <p className="text-xs text-gray-500">
              New columns calculated from others. Use the new names of renamed columns.
            </p>
            <RuleListEditor
              items={form.derived}
              fields={[
                { key: 'name', placeholder: 'new_column', width: 'w-48' },
                { key: 'expression', placeholder: 'e.g. quantity * price', width: 'min-w-64 flex-1' },
              ]}
              onChange={(items) => setFormField('derived', items)}
              newItem={emptyDerived}
              addLabel="Add derived column"
              emptyText="No derived columns."
            />
          </section>

          <section className={card}>
            <h2 className="text-lg font-semibold">3. Row filter</h2>
            <TextField
              className={field}
              placeholder="Optional, e.g. amount > 0 — rows that don't match are removed"
              value={form.rowFilter}
              onChange={(e) => setFormField('rowFilter', e.target.value)}
            />
          </section>

          <section className={card}>
            <h2 className="text-lg font-semibold">4. Data quality checks</h2>
            <p className="text-xs text-gray-500">
              warn = keep the row and count it · drop = remove it · quarantine = remove it and keep a copy in the
              quarantine table.
            </p>
            <RuleListEditor
              items={form.expectations}
              fields={[
                { key: 'name', placeholder: 'check_name', width: 'w-48' },
                { key: 'condition', placeholder: 'e.g. quantity > 0', width: 'min-w-64 flex-1' },
                { key: 'action', options: options.actions, width: 'w-36' },
              ]}
              onChange={(items) => setFormField('expectations', items)}
              newItem={emptyExpectation}
              addLabel="Add check"
              emptyText="No checks."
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
              disabled={!!busy}
              onClick={() => run('save')}
            >
              {busy === 'save' ? 'Checking and saving…' : 'Save rules'}
            </button>
            <span className="text-xs text-gray-500">Dry run writes nothing. Save checks the rules again first.</span>
            <RunPipelineButton />
          </div>
        </>
      )}

      {error && <p className="whitespace-pre-wrap rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded bg-green-50 p-3 text-sm text-green-700">{notice}</p>}

      {result && (
        <section className={card}>
          <h2 className="text-lg font-semibold">Dry run result</h2>
          <PreviewResults result={result} />
        </section>
      )}
    </div>
  )
}