import { useState } from 'react'
import { Pencil, X } from 'lucide-react'
import { ChartsEditor, GoldEditor, SilverEditor } from './PlanEditors'
import { Choice, Dropdown, TextField } from '../ui/FormControls'
import {
  chartTypesFor,
  describeJoins,
  describeRule,
  goldSuffix,
  planSources,
  removeChart,
  removeGroupBy,
  removeMeasure,
  removeSilverItem,
  renameGold,
  updateChart,
} from '../../utils/planEdits'

function RemoveButton({ label, onClick, disabled }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled}
      className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30">
      <X className="h-3.5 w-3.5" />
    </button>
  )
}

function Row({ children, onRemove, label, disabled, locked }) {
  return (
    <li className="flex items-center justify-between gap-2 rounded border border-slate-100 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-700">
      <span className="min-w-0 break-all">{children}</span>
      {!locked && <RemoveButton label={label} onClick={onRemove} disabled={disabled} />}
    </li>
  )
}

function Section({ title, hint, onEdit, children }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-700">
          {title} {hint && <span className="font-normal text-slate-400">{hint}</span>}
        </h4>
        {onEdit && (
          <button type="button" onClick={onEdit}
            className="inline-flex items-center gap-1 rounded border border-indigo-200 px-2 py-0.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50">
            <Pencil className="h-3 w-3" /> Add or change
          </button>
        )}
      </div>
      {children}
    </div>
  )
}

// The AI's plan, editable before Build: quick removes and renames in the summary, or "Add or change" for the
// full editors (the same rule controls as the Silver, Gold and Dashboard pages). The save routes check
// everything again against the real tables during Build.
// `options` = { silver, gold, charts } from the backend's /options routes; the editors need them.
// One source's Silver rules, each with a quick remove
function SilverSummary({ silver, locked, onRemove }) {
  return (
    <>
      {silver.primary_keys.length > 0 && (
        <p className="text-xs text-slate-600">
          Primary key: <span className="font-mono">{silver.primary_keys.join(', ')}</span> (latest row per key is kept)
        </p>
      )}
      <ul className="space-y-1">
        {silver.columns.map((rule, i) => (
          <Row key={`c-${rule.name}`} label={`Remove rule for ${rule.name}`} locked={locked}
            onRemove={() => onRemove('columns', i)}>
            {describeRule(rule)}
          </Row>
        ))}
        {silver.derived_columns.map((d, i) => (
          <Row key={`d-${d.name}`} label={`Remove derived column ${d.name}`} locked={locked}
            onRemove={() => onRemove('derived_columns', i)}>
            new column {d.name} = {d.expression}
          </Row>
        ))}
        {silver.expectations.map((e, i) => (
          <Row key={`e-${e.name}`} label={`Remove check ${e.name}`} locked={locked}
            onRemove={() => onRemove('expectations', i)}>
            check {e.name}: {e.condition} ({e.action})
          </Row>
        ))}
      </ul>
      {silver.row_filter && (
        <p className="font-mono text-xs text-slate-600">keep rows where {silver.row_filter}</p>
      )}
      {silver.columns.length + silver.derived_columns.length + silver.expectations.length === 0 && (
        <p className="text-xs text-slate-500">No rules: Silver keeps the columns as they are.</p>
      )}
    </>
  )
}

// `bronzeColumns(sourceIndex)` gives the planned Bronze columns with types of one source (0 = the Gold base).
// A plan for several files has one Silver section per source, and its Gold table can join them.
export default function PlanCard({ plan, onChange, locked = false, bronzeColumns = () => [], options = null }) {
  const { gold, charts } = plan
  const sources = planSources(plan)
  const joins = describeJoins(plan)
  const types = chartTypesFor(plan)
  const [editing, setEditing] = useState(null) // 'silver:<n>' | 'gold' | 'charts' | null (one editor at a time)
  const canEdit = !locked && options && !editing
  const edit = (section) => (canEdit ? () => setEditing(section) : null)
  const close = { onCancel: () => setEditing(null) }
  const apply = (next) => {
    onChange(next)
    setEditing(null)
  }

  if (editing && !locked) {
    if (editing.startsWith('silver:')) {
      const index = Number(editing.split(':')[1])
      const name = sources[index].source_name
      return (
        <Section title={sources.length > 1 ? `Silver: ${name}` : 'Silver: cleaning rules'} hint="editing">
          <SilverEditor plan={plan} sourceIndex={index} bronzeColumns={bronzeColumns(index)} options={options.silver}
            onApply={apply} {...close} />
        </Section>
      )
    }
    const editors = {
      gold: <GoldEditor plan={plan} options={options.gold} onApply={apply} {...close} />,
      charts: <ChartsEditor plan={plan} options={options.charts} onApply={apply} {...close} />,
    }
    const titles = { gold: 'Gold: business table', charts: 'Dashboard: charts' }
    return (
      <Section title={titles[editing]} hint="editing">
        {editors[editing]}
      </Section>
    )
  }

  return (
    <div className="space-y-5">
      {sources.map((source, index) => (
        <Section key={source.source_name} title={sources.length > 1 ? `Silver: ${source.source_name}` : 'Silver: cleaning rules'}
          hint={`table silver.${source.source_name}`} onEdit={edit(`silver:${index}`)}>
          <SilverSummary silver={source.silver} locked={locked}
            onRemove={(key, i) => onChange(removeSilverItem(plan, key, i, index))} />
        </Section>
      ))}

      <Section title="Gold: business table" onEdit={edit('gold')}>
        <div className="flex items-center gap-1 text-sm">
          <span className="font-mono text-slate-500">gold.{plan.source_name}_</span>
          <TextField aria-label="Gold table name" value={goldSuffix(plan)} disabled={locked}
            className="w-56 rounded border border-gray-300 px-2 py-1 font-mono text-sm"
            onChange={(e) => onChange(renameGold(plan, e.target.value))} />
        </div>
        {sources.length > 1 && (
          <div className="font-mono text-xs text-slate-600">
            <p>from {gold.base}</p>
            {joins.map((text) => <p key={text}>{text}</p>)}
          </div>
        )}
        <ul className="space-y-1">
          {gold.group_by.map((col) => (
            <Row key={`g-${col}`} label={`Stop grouping by ${col}`} locked={locked}
              onRemove={() => onChange(removeGroupBy(plan, col))}>
              group by {col}
            </Row>
          ))}
          {gold.measures.map((m) => (
            <Row key={`m-${m.name}`} label={`Remove measure ${m.name}`} locked={locked}
              disabled={gold.measures.length <= 1} onRemove={() => onChange(removeMeasure(plan, m.name))}>
              {m.name} = {m.func}({m.column})
            </Row>
          ))}
        </ul>
      </Section>

      <Section title="Dashboard: charts" hint={`dashboard ${plan.gold_name}`} onEdit={edit('charts')}>
        <ul className="space-y-2">
          {charts.map((chart, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 rounded border border-slate-100 bg-slate-50 px-2 py-1.5">
              <TextField aria-label={`Chart ${i + 1} title`} value={chart.title} disabled={locked} maxLength={80}
                className="min-w-40 flex-1 rounded border border-gray-300 px-2 py-1 text-sm"
                onChange={(e) => onChange(updateChart(plan, i, { title: e.target.value }))} />
              <Dropdown aria-label={`Chart ${i + 1} type`} value={chart.type} disabled={locked}
                className="rounded border border-gray-300 px-2 py-1 text-sm"
                onChange={(e) => onChange(updateChart(plan, i, { type: e.target.value }))}>
                {types.map((t) => <Choice key={t} value={t}>{t}</Choice>)}
              </Dropdown>
              <span className="font-mono text-xs text-slate-500">
                {chart.metric}{chart.dimension ? ` by ${chart.dimension}` : ''}
              </span>
              {!locked && (
                <RemoveButton label={`Remove chart ${chart.title}`} disabled={charts.length <= 1}
                  onClick={() => onChange(removeChart(plan, i))} />
              )}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  )
}
