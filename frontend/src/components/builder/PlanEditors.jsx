import { useState } from 'react'
import ColumnRulesTable from '../silver/ColumnRulesTable'
import RuleListEditor from '../silver/RuleListEditor'
import { TextField } from '../ui/FormControls'
import { configFromForm, emptyDerived, emptyExpectation, formFromConfig } from '../../utils/silverRules'
import { emptyMeasure } from '../../utils/goldRules'
import {
  applyCharts,
  applyGold,
  applySilver,
  chartRows,
  goldColumns,
  newChartRow,
  silverOf,
} from '../../utils/planEdits'

const field = 'w-full rounded border border-gray-300 px-2 py-1 text-sm'
const small = 'block text-xs font-medium text-slate-600'

// Shared frame: the editor, an error line, and Apply / Cancel.
// `apply` returns the new plan or throws an Error with a message for the user.
function EditorFrame({ children, apply, onApply, onCancel }) {
  const [error, setError] = useState('')
  const save = () => {
    try {
      onApply(apply())
    } catch (e) {
      setError(e.message)
    }
  }
  return (
    <div className="space-y-3 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3">
      {children}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={save}
          className="rounded bg-indigo-600 px-3 py-1 text-sm font-medium text-white hover:bg-indigo-700">
          Apply
        </button>
        <button type="button" onClick={onCancel}
          className="rounded border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-50">
          Cancel
        </button>
      </div>
    </div>
  )
}

// Silver: the same rule table and lists as the Silver page, on the planned Bronze columns of one source
export function SilverEditor({ plan, sourceIndex = 0, bronzeColumns, options, onApply, onCancel }) {
  const [form, setForm] = useState(() => formFromConfig(bronzeColumns, silverOf(plan, sourceIndex)))
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))
  return (
    <EditorFrame apply={() => applySilver(plan, configFromForm(form), sourceIndex)} onApply={onApply} onCancel={onCancel}>
      <div>
        <label className={small} htmlFor="plan-keys">Primary key column(s), comma-separated</label>
        <TextField id="plan-keys" className={field} value={form.primaryKeysText}
          onChange={(e) => set('primaryKeysText', e.target.value)} />
      </div>
      <ColumnRulesTable rules={form.rules} options={options} onChange={(rules) => set('rules', rules)} />
      <p className={small}>Derived columns</p>
      <RuleListEditor items={form.derived} onChange={(items) => set('derived', items)} newItem={emptyDerived}
        fields={[
          { key: 'name', placeholder: 'new_column', width: 'w-40' },
          { key: 'expression', placeholder: 'e.g. quantity * price', width: 'min-w-48 flex-1' },
        ]}
        addLabel="Add derived column" emptyText="No derived columns." />
      <div>
        <label className={small} htmlFor="plan-filter">Row filter (optional)</label>
        <TextField id="plan-filter" className={field} placeholder="e.g. amount > 0" value={form.rowFilter}
          onChange={(e) => set('rowFilter', e.target.value)} />
      </div>
      <p className={small}>Data quality checks</p>
      <RuleListEditor items={form.expectations} onChange={(items) => set('expectations', items)} newItem={emptyExpectation}
        fields={[
          { key: 'name', placeholder: 'check_name', width: 'w-40' },
          { key: 'condition', placeholder: 'e.g. quantity > 0', width: 'min-w-48 flex-1' },
          { key: 'action', options: options.actions, width: 'w-32' },
        ]}
        addLabel="Add check" emptyText="No checks." />
    </EditorFrame>
  )
}

// Gold: group-by chips and the measure list, over the columns the Silver tables (base and joins) will have
export function GoldEditor({ plan, options, onApply, onCancel }) {
  const columns = goldColumns(plan)
  const [groupBy, setGroupBy] = useState(plan.gold.group_by)
  const [measures, setMeasures] = useState(plan.gold.measures.map((m) => ({ ...m })))
  const toggle = (c) => setGroupBy((g) => (g.includes(c) ? g.filter((x) => x !== c) : [...g, c]))
  return (
    <EditorFrame apply={() => applyGold(plan, { groupBy, measures })} onApply={onApply} onCancel={onCancel}>
      <p className={small}>Group by (one Gold row per combination). Click to select.</p>
      <div className="flex flex-wrap gap-2">
        {columns.map((c) => (
          <button key={c} type="button" onClick={() => toggle(c)}
            className={`rounded-full border px-3 py-1 text-xs ${groupBy.includes(c)
              ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-gray-300 text-gray-700 hover:bg-gray-50'}`}>
            {c}
          </button>
        ))}
      </div>
      <p className={small}>Measures (sum and avg need a number column)</p>
      <RuleListEditor items={measures} onChange={setMeasures} newItem={() => emptyMeasure(columns[0])}
        fields={[
          { key: 'name', placeholder: 'result_name', width: 'w-40' },
          { key: 'func', options: options.functions, width: 'w-36' },
          { key: 'column', options: columns, width: 'w-44' },
        ]}
        addLabel="Add measure" emptyText="No measures yet. Add at least one." />
    </EditorFrame>
  )
}

// Charts: title, type, dimension (a Gold group-by column) and metric (a measure)
export function ChartsEditor({ plan, options, onApply, onCancel }) {
  const [rows, setRows] = useState(() => chartRows(plan))
  const dims = plan.gold.group_by
  const types = dims.length ? options.chart_types : ['kpi']
  return (
    <EditorFrame apply={() => applyCharts(plan, rows)} onApply={onApply} onCancel={onCancel}>
      <p className="text-xs text-slate-500">
        A kpi shows one total and ignores the group-by column. Other types draw one bar, point or slice per group.
      </p>
      <RuleListEditor items={rows} onChange={setRows} newItem={() => newChartRow(plan)}
        fields={[
          { key: 'title', placeholder: 'Chart title', width: 'min-w-48 flex-1' },
          { key: 'type', options: types, width: 'w-28' },
          ...(dims.length ? [{ key: 'dimension', options: dims, width: 'w-40' }] : []),
          { key: 'metric', options: plan.gold.measures.map((m) => m.name), width: 'w-44' },
        ]}
        addLabel="Add chart" emptyText="No charts. Add at least one." />
    </EditorFrame>
  )
}
