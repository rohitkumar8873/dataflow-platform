import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bot, CheckCircle2, Circle, FileUp, Hammer, Loader2, RotateCcw, Sparkles, User, X, XCircle } from 'lucide-react'
import Card from '../components/ui/Card'
import PlanCard from '../components/builder/PlanCard'
import PreviewTable from '../components/upload/PreviewTable'
import { TextField } from '../components/ui/FormControls'
import { builderApi, planPipeline } from '../services/builderService'
import { getSilverOptions } from '../services/silverService'
import { getGoldOptions } from '../services/goldService'
import { getChartOptions } from '../services/dashboardService'
import { validateIdentifier } from '../utils/identifiers'
import { bronzeColumnsFor, planProblem, planSources } from '../utils/planEdits'
import { fileKey, groupBySource, suggestSourceName } from '../utils/sourceNames'
import { BUILD_STEPS, runBuild } from '../utils/pipelineBuild'

const ACCEPT = '.csv,.xlsx,.json,.jsonl,.ndjson,.parquet'
const EXAMPLES = ['revenue by city', 'orders per month', 'average price by category']
const MAX_FILES = 10 // the backend's limit too
const primary =
  'inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50'
const secondary =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50'

let nextId = 1

// Why the chosen files can't be planned yet, or '' (each needs a valid source name)
function filesProblem(entries) {
  for (const entry of entries) {
    const error = validateIdentifier(entry.sourceName)
    if (error) return `${entry.file.name}: ${error}`
  }
  return ''
}

function Bubble({ who, children }) {
  const isUser = who === 'user'
  const Icon = isUser ? User : Bot
  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
      <span className={`mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${isUser ? 'bg-slate-200' : 'bg-indigo-100'}`}>
        <Icon className={`h-4 w-4 ${isUser ? 'text-slate-600' : 'text-indigo-600'}`} />
      </span>
      <div className={`min-w-0 max-w-3xl flex-1 space-y-3 rounded-xl border p-4 text-sm ${isUser ? 'border-slate-200 bg-slate-50' : 'border-indigo-100 bg-white'}`}>
        {children}
      </div>
    </div>
  )
}

function PreviewDetails({ title, preview }) {
  return (
    <details className="rounded border border-slate-200 p-2">
      <summary className="cursor-pointer text-xs text-slate-600">
        {title}: {preview.columns.length} columns, first {preview.preview_row_count} rows
      </summary>
      <div className="mt-2">
        <PreviewTable columns={preview.columns} rows={preview.rows.slice(0, 5)} />
      </div>
    </details>
  )
}

const STEP_ICONS = {
  done: <CheckCircle2 className="h-4 w-4 text-emerald-600" />,
  running: <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />,
  failed: <XCircle className="h-4 w-4 text-red-600" />,
}

export default function BuilderPage() {
  const navigate = useNavigate()
  const fileRef = useRef(null)
  const landed = useRef(new Set()) // sources already stored by this Build (a retry skips them)
  const [entries, setEntries] = useState([]) // [{ id, file, sourceName }], one per file
  const [notice, setNotice] = useState('')
  const [instruction, setInstruction] = useState('')
  const [asked, setAsked] = useState(null) // what the user sent: { sources: [{ sourceName, fileNames }], instruction }
  const [planning, setPlanning] = useState(false)
  const [planError, setPlanError] = useState('')
  const [result, setResult] = useState(null) // { preview, plan }
  const [plan, setPlan] = useState(null) // the editable copy
  const [steps, setSteps] = useState({}) // id -> { state, message }
  const [building, setBuilding] = useState(false)
  const [options, setOptions] = useState(null) // allowed values for the plan editors, from the backend

  // Once: the same allowed values the Silver, Gold and Dashboard pages use (cast types, functions, chart types...)
  useEffect(() => {
    let active = true
    Promise.all([getSilverOptions(), getGoldOptions(), getChartOptions()])
      .then(([silver, gold, charts]) => active && setOptions({ silver, gold, charts }))
      .catch(() => active && setOptions(null)) // the editors stay hidden; quick edits still work
    return () => {
      active = false
    }
  }, [])

  const nameError = filesProblem(entries)
  const groups = groupBySource(entries)
  const started = Object.keys(steps).length > 0
  const finished = steps.dashboard?.state === 'done'
  const failedIndex = BUILD_STEPS.findIndex((s) => steps[s.id]?.state === 'failed')
  const problem = plan ? planProblem(plan) : null

  function chooseFiles(fileList) {
    setNotice('')
    const known = new Set(entries.map((e) => fileKey(e.file)))
    const chosen = Array.from(fileList ?? []).filter((f) => !known.has(fileKey(f)))
    const room = MAX_FILES - entries.length
    if (chosen.length > room) setNotice(`Up to ${MAX_FILES} files in one plan: ${chosen.length - room} were left out.`)
    const added = chosen.slice(0, Math.max(room, 0))
      .map((file) => ({ id: nextId++, file, sourceName: suggestSourceName(file.name) }))
    setEntries((list) => [...list, ...added])
  }

  const rename = (id, sourceName) => setEntries((list) => list.map((e) => (e.id === id ? { ...e, sourceName } : e)))
  const removeEntry = (id) => setEntries((list) => list.filter((e) => e.id !== id))

  async function makePlan() {
    if (entries.length === 0 || nameError || planning) return
    setAsked({
      sources: groups.map((g) => ({ sourceName: g.sourceName, fileNames: g.items.map((e) => e.file.name) })),
      instruction: instruction.trim(),
    })
    setPlanning(true)
    setPlanError('')
    setResult(null)
    setPlan(null)
    setSteps({})
    landed.current = new Set()
    try {
      const answer = await planPipeline(entries, instruction.trim())
      setResult(answer)
      setPlan(answer.plan)
    } catch (e) {
      setPlanError(e.message)
    } finally {
      setPlanning(false)
    }
  }

  async function build(startAt = 0) {
    setBuilding(true)
    const onStep = (id, state, message = '') => setSteps((s) => ({ ...s, [id]: { state, message } }))
    try {
      const sources = groups.map((g) => ({ sourceName: g.sourceName, files: g.items.map((e) => e.file) }))
      await runBuild({ sources, plan, api: builderApi, onStep, startAt, landed: landed.current })
    } catch {
      // the failed step shows its own message
    } finally {
      setBuilding(false)
    }
  }

  // Back to the form, keeping the files, names and goal, so the user can change them and ask again
  function changeRequest() {
    setAsked(null)
    setResult(null)
    setPlan(null)
  }

  function startOver() {
    setEntries([])
    setNotice('')
    landed.current = new Set()
    setInstruction('')
    setAsked(null)
    setResult(null)
    setPlan(null)
    setPlanError('')
    setSteps({})
  }

  // The plan can be edited before Build, and again after a failed step (e.g. remove the rule that failed)
  const locked = building || finished
  // The preview of each planned source, for the Silver rule editors (0 = the Gold base)
  const previewOf = (index) => {
    const name = planSources(plan)[index].source_name
    return result.sources?.find((s) => s.source_name === name)?.preview ?? result.preview
  }
  const landLabel = groups.length > 1 ? `Store the files and register the ${groups.length} Bronze sources`
    : entries.length > 1 ? 'Store the files and register them as one Bronze source'
      : 'Store the file and register it as a Bronze source'

  return (
    <div className="space-y-6">
      <Bubble who="ai">
        <p className="font-medium text-slate-800">Hi! Give me one or more files and I will plan their whole pipeline.</p>
        <p className="text-slate-600">
          I read the column names and a few sample rows, then suggest Silver cleaning rules for each source, one Gold
          table (joining the sources when it helps) and dashboard charts. You can edit the plan, then one Build click
          creates the Bronze, Silver and Gold tables and the dashboard (about 3 to 4 minutes).
        </p>
      </Bubble>

      {!asked || planError ? (
        <Card title="Your files">
          <TextField ref={fileRef} type="file" accept={ACCEPT} multiple className="hidden"
            onChange={(e) => {
              chooseFiles(e.target.files)
              e.target.value = '' // allows choosing the same file again
            }} />
          <div role="button" tabIndex={0}
            onClick={() => fileRef.current?.click()}
            onKeyDown={(e) => e.key === 'Enter' && fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              chooseFiles(e.dataTransfer.files)
            }}
            className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-8 text-center hover:border-indigo-400 hover:bg-indigo-50/40">
            <FileUp className="h-7 w-7 text-indigo-500" />
            <p className="text-sm font-medium text-slate-700">
              {entries.length ? 'Drag more files here, or click to add more' : 'Drag one or more files here, or click to browse'}
            </p>
            <p className="text-xs text-slate-500">CSV, Excel (.xlsx), JSON, JSON Lines (.jsonl) or Parquet · up to {MAX_FILES} files</p>
          </div>
          {notice && <p className="mt-2 text-sm text-amber-700">{notice}</p>}

          {entries.length > 0 && (
            <div className="mt-4 space-y-2">
              <p className="text-xs text-slate-500">
                Source names must be new: each becomes a Bronze and Silver table. Give files the same source name when
                they hold the same columns (for example one file per day).
              </p>
              <ul className="space-y-2">
                {entries.map((entry) => {
                  const error = validateIdentifier(entry.sourceName)
                  return (
                    <li key={entry.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 px-3 py-2">
                      <span className="min-w-40 flex-1 break-all text-sm text-slate-800">{entry.file.name}</span>
                      <div className="w-64">
                        <TextField aria-label={`Source name for ${entry.file.name}`} value={entry.sourceName}
                          onChange={(e) => rename(entry.id, e.target.value)} placeholder="sales_2024"
                          className="w-full rounded border border-gray-300 px-2 py-1 font-mono text-sm" />
                        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
                      </div>
                      <button type="button" onClick={() => removeEntry(entry.id)} aria-label={`Remove ${entry.file.name}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  )
                })}
              </ul>
              {entries.length > 1 && (
                <p className="text-xs text-slate-600">
                  {entries.length} files as {groups.length} {groups.length === 1 ? 'source' : 'sources'}:{' '}
                  <span className="font-mono">{groups.map((g) => g.sourceName).join(', ')}</span>
                </p>
              )}
            </div>
          )}

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label htmlFor="builder-goal" className="block text-sm font-medium text-slate-700">What do you want to see? (optional)</label>
              <TextField id="builder-goal" value={instruction} maxLength={300} onChange={(e) => setInstruction(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && makePlan()}
                placeholder="e.g. revenue by city" className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5 text-sm" />
              <div className="mt-1 flex flex-wrap gap-1">
                {EXAMPLES.map((ex) => (
                  <button key={ex} type="button" onClick={() => setInstruction(ex)}
                    className="rounded-full border border-slate-200 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50">
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <button type="button" className={primary} disabled={entries.length === 0 || Boolean(nameError) || planning} onClick={makePlan}>
              <Sparkles className="h-4 w-4" /> Make a plan
            </button>
            {planError && <p className="text-sm text-red-600">{planError}</p>}
          </div>
        </Card>
      ) : null}

      {asked && !planError && (
        <Bubble who="user">
          {asked.sources.map((source) => (
            <p key={source.sourceName}>
              <span className="font-medium">{source.fileNames.join(', ')}</span> as source{' '}
              <span className="font-mono">{source.sourceName}</span>
            </p>
          ))}
          {asked.instruction && <p className="text-slate-600">Goal: {asked.instruction}</p>}
        </Bubble>
      )}

      {planning && (
        <Bubble who="ai">
          <p className="flex items-center gap-2 text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" /> Reading the {entries.length > 1 ? 'files' : 'file'} and planning the pipeline… (up to a minute)
          </p>
        </Bubble>
      )}

      {result && plan && (
        <Bubble who="ai">
          {plan.explanation && <p className="text-slate-700">{plan.explanation}</p>}
          {planSources(plan).length === 1 ? (
            <PreviewDetails title="File preview" preview={previewOf(0)} />
          ) : (
            <details className="rounded border border-slate-200 p-2">
              <summary className="cursor-pointer text-xs text-slate-600">
                File previews: {planSources(plan).length} sources
              </summary>
              <div className="mt-2 space-y-2">
                {planSources(plan).map((source, index) => (
                  <PreviewDetails key={source.source_name} title={source.source_name} preview={previewOf(index)} />
                ))}
              </div>
            </details>
          )}
          <PlanCard plan={plan} onChange={setPlan} locked={locked} options={options}
            bronzeColumns={(index) => bronzeColumnsFor(plan, previewOf(index), index)} />
          {!started && (
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
              <button type="button" className={primary} disabled={building || Boolean(problem)} onClick={() => build(0)}>
                <Hammer className="h-4 w-4" /> Build pipeline and dashboard
              </button>
              <button type="button" className={secondary} onClick={changeRequest}>
                <RotateCcw className="h-4 w-4" /> Change files or goal
              </button>
              <button type="button" className={secondary} onClick={startOver}>Start over</button>
              {problem && <span className="text-sm text-red-600">{problem}</span>}
            </div>
          )}
        </Bubble>
      )}

      {started && (
        <Bubble who="ai">
          <p className="font-medium text-slate-800">{finished ? 'Done! Your pipeline and dashboard are ready.' : 'Building…'}</p>
          <ol className="space-y-2">
            {BUILD_STEPS.map((step) => {
              const s = steps[step.id]
              return (
                <li key={step.id} className="flex items-start gap-2">
                  <span className="mt-0.5">{STEP_ICONS[s?.state] || <Circle className="h-4 w-4 text-slate-300" />}</span>
                  <span>
                    <span className={s ? 'text-slate-800' : 'text-slate-400'}>{step.id === 'land' ? landLabel : step.label}</span>
                    {s?.message && <span className="block text-xs text-red-600">{s.message}</span>}
                  </span>
                </li>
              )
            })}
          </ol>
          {failedIndex >= 0 && !building && (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className={primary} onClick={() => build(failedIndex)}>
                <RotateCcw className="h-4 w-4" /> Retry from this step
              </button>
              <span className="text-xs text-slate-500">
                Steps that finished are kept. You can remove the rule that failed in the plan above, then retry.
              </span>
            </div>
          )}
          {finished && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={primary} onClick={() => navigate('/dashboards')}>
                Open dashboard “{plan.gold_name}”
              </button>
              <button type="button" className={secondary} onClick={() => navigate('/bronze')}>Bronze</button>
              <button type="button" className={secondary} onClick={() => navigate('/silver')}>Silver</button>
              <button type="button" className={secondary} onClick={() => navigate('/gold')}>Gold</button>
              <button type="button" className={secondary} onClick={startOver}>Build another</button>
            </div>
          )}
        </Bubble>
      )}
    </div>
  )
}
