import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bot, CheckCircle2, Circle, FileUp, Hammer, Loader2, RotateCcw, Sparkles, User, XCircle } from 'lucide-react'
import Card from '../components/ui/Card'
import PlanCard from '../components/builder/PlanCard'
import PreviewTable from '../components/upload/PreviewTable'
import { TextField } from '../components/ui/FormControls'
import { builderApi, planPipeline } from '../services/builderService'
import { getSilverOptions } from '../services/silverService'
import { getGoldOptions } from '../services/goldService'
import { getChartOptions } from '../services/dashboardService'
import { validateIdentifier } from '../utils/identifiers'
import { bronzeColumnsFor, planProblem } from '../utils/planEdits'
import { BUILD_STEPS, runBuild } from '../utils/pipelineBuild'

const ACCEPT = '.csv,.xlsx,.json,.jsonl,.ndjson,.parquet'
const EXAMPLES = ['revenue by city', 'orders per month', 'average price by category']
const primary =
  'inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50'
const secondary =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50'

// "Sales Report 2024.xlsx" -> "sales_report_2024"
function suggestSourceName(filename) {
  let name = filename.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
  if (/^[0-9]/.test(name)) name = `src_${name}`
  return name.slice(0, 100)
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

const STEP_ICONS = {
  done: <CheckCircle2 className="h-4 w-4 text-emerald-600" />,
  running: <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />,
  failed: <XCircle className="h-4 w-4 text-red-600" />,
}

export default function BuilderPage() {
  const navigate = useNavigate()
  const fileRef = useRef(null)
  const [file, setFile] = useState(null)
  const [sourceName, setSourceName] = useState('')
  const [instruction, setInstruction] = useState('')
  const [asked, setAsked] = useState(null) // what the user sent: { fileName, sourceName, instruction }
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

  const nameError = validateIdentifier(sourceName)
  const started = Object.keys(steps).length > 0
  const finished = steps.dashboard?.state === 'done'
  const failedIndex = BUILD_STEPS.findIndex((s) => steps[s.id]?.state === 'failed')
  const problem = plan ? planProblem(plan) : null

  function chooseFile(selected) {
    if (!selected) return
    setFile(selected)
    setSourceName(suggestSourceName(selected.name))
  }

  async function makePlan() {
    if (!file || nameError || planning) return
    setAsked({ fileName: file.name, sourceName, instruction: instruction.trim() })
    setPlanning(true)
    setPlanError('')
    setResult(null)
    setPlan(null)
    setSteps({})
    try {
      const answer = await planPipeline(file, sourceName, instruction.trim())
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
      await runBuild({ file, plan, api: builderApi, onStep, startAt })
    } catch {
      // the failed step shows its own message
    } finally {
      setBuilding(false)
    }
  }

  // Back to the form, keeping the file, name and goal, so the user can change the goal and ask again
  function changeRequest() {
    setAsked(null)
    setResult(null)
    setPlan(null)
  }

  function startOver() {
    setFile(null)
    setSourceName('')
    setInstruction('')
    setAsked(null)
    setResult(null)
    setPlan(null)
    setPlanError('')
    setSteps({})
  }

  // The plan can be edited before Build, and again after a failed step (e.g. remove the rule that failed)
  const locked = building || finished

  return (
    <div className="space-y-6">
      <Bubble who="ai">
        <p className="font-medium text-slate-800">Hi! Give me one file and I will plan its whole pipeline.</p>
        <p className="text-slate-600">
          I read the column names and a few sample rows, then suggest Silver cleaning rules, one Gold table and dashboard
          charts. You can edit the plan, then one Build click creates the Bronze, Silver and Gold tables and the dashboard
          (about 3 to 4 minutes).
        </p>
      </Bubble>

      {!asked || planError ? (
        <Card title="Your file">
          <TextField ref={fileRef} type="file" accept={ACCEPT} className="hidden"
            onChange={(e) => {
              chooseFile(e.target.files[0])
              e.target.value = '' // allows choosing the same file again
            }} />
          <div role="button" tabIndex={0}
            onClick={() => fileRef.current?.click()}
            onKeyDown={(e) => e.key === 'Enter' && fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              chooseFile(e.dataTransfer.files[0])
            }}
            className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-8 text-center hover:border-indigo-400 hover:bg-indigo-50/40">
            <FileUp className="h-7 w-7 text-indigo-500" />
            <p className="text-sm font-medium text-slate-700">{file ? file.name : 'Drag a file here, or click to browse'}</p>
            <p className="text-xs text-slate-500">CSV, Excel (.xlsx), JSON, JSON Lines (.jsonl) or Parquet</p>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="builder-source" className="block text-sm font-medium text-slate-700">Source name</label>
              <TextField id="builder-source" value={sourceName} onChange={(e) => setSourceName(e.target.value)}
                placeholder="sales_2024" className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5 font-mono text-sm" />
              <p className={`mt-1 text-xs ${file && nameError ? 'text-red-600' : 'text-slate-500'}`}>
                {file && nameError ? nameError : 'Must be a new name. It becomes the Bronze and Silver table name.'}
              </p>
            </div>
            <div>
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
            <button type="button" className={primary} disabled={!file || Boolean(nameError) || planning} onClick={makePlan}>
              <Sparkles className="h-4 w-4" /> Make a plan
            </button>
            {planError && <p className="text-sm text-red-600">{planError}</p>}
          </div>
        </Card>
      ) : null}

      {asked && !planError && (
        <Bubble who="user">
          <p>
            <span className="font-medium">{asked.fileName}</span> as source <span className="font-mono">{asked.sourceName}</span>
          </p>
          {asked.instruction && <p className="text-slate-600">Goal: {asked.instruction}</p>}
        </Bubble>
      )}

      {planning && (
        <Bubble who="ai">
          <p className="flex items-center gap-2 text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" /> Reading the file and planning the pipeline… (up to a minute)
          </p>
        </Bubble>
      )}

      {result && plan && (
        <Bubble who="ai">
          {plan.explanation && <p className="text-slate-700">{plan.explanation}</p>}
          <details className="rounded border border-slate-200 p-2">
            <summary className="cursor-pointer text-xs text-slate-600">
              File preview: {result.preview.columns.length} columns, first {result.preview.preview_row_count} rows
            </summary>
            <div className="mt-2">
              <PreviewTable columns={result.preview.columns} rows={result.preview.rows.slice(0, 5)} />
            </div>
          </details>
          <PlanCard plan={plan} onChange={setPlan} locked={locked} options={options}
            bronzeColumns={bronzeColumnsFor(plan, result.preview)} />
          {!started && (
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
              <button type="button" className={primary} disabled={building || Boolean(problem)} onClick={() => build(0)}>
                <Hammer className="h-4 w-4" /> Build pipeline and dashboard
              </button>
              <button type="button" className={secondary} onClick={changeRequest}>
                <RotateCcw className="h-4 w-4" /> Change file or goal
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
                    <span className={s ? 'text-slate-800' : 'text-slate-400'}>{step.label}</span>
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
