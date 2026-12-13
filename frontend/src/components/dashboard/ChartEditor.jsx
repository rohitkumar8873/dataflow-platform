import { Choice, Dropdown, TextField } from '../ui/FormControls'

const field = 'w-full rounded border border-gray-300 px-3 py-2 text-sm'
const label = 'block text-xs font-medium text-gray-600'





function Pick({ id, text, value, values, onChange, placeholder }) {
  return (
    <div>
      <label className={label} htmlFor={id}>
        {text}
      </label>
      <Dropdown id={id} className={field} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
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

// Form for one chart. Every choice comes from the backend (Gold columns + allowed options).
export default function ChartEditor({ draft, tables, options, onChange, onSubmit, onCancel, submitLabel }) {
  const columns = tables.find((t) => t.name === draft.table)?.columns || []
  // sum/avg/min/max need a number column; count works on any column
  const metricColumns = columns.filter((c) => draft.agg === 'count' || c.numeric).map((c) => c.name)
  const dimensionColumns = columns.map((c) => c.name).filter((c) => c !== draft.metric)
  const set = (changes) => onChange({ ...draft, ...changes })
  const ready = draft.title.trim() && draft.table && draft.metric && (draft.type === 'kpi' || draft.dimension)

  return (
    <div className="space-y-4 rounded-lg border border-indigo-200 bg-indigo-50/40 p-4">
      <div className="grid gap-4 md:grid-cols-3">
        <div className="md:col-span-2">
          <label className={label} htmlFor="chart-title">
            Title
          </label>
          <TextField
            id="chart-title"
            className={field}
            placeholder="e.g. Revenue by city"
            value={draft.title}
            onChange={(e) => set({ title: e.target.value })}
          />
        </div>
        <Pick id="chart-type" text="Chart type" value={draft.type} values={options.chart_types} onChange={(type) => set({ type })} />
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Pick
          id="chart-table"
          text="Gold table"
          value={draft.table}
          values={tables.map((t) => t.name)}
          onChange={(table) => set({ table, dimension: '', metric: '' })}
        />
        <Pick
          id="chart-agg"
          text="Aggregate"
          value={draft.agg}
          values={options.aggregates}
          onChange={(agg) => set({ agg, metric: '' })}
        />
        <Pick
          id="chart-metric"
          text="Metric (number)"
          value={draft.metric}
          values={metricColumns}
          placeholder="Choose…"
          onChange={(metric) => set({ metric })}
        />
        {draft.type !== 'kpi' && (
          <Pick
            id="chart-dimension"
            text="Dimension (group by)"
            value={draft.dimension}
            values={dimensionColumns}
            placeholder="Choose…"
            onChange={(dimension) => set({ dimension })}
          />
        )}
      </div>

      {draft.type !== 'kpi' && (
        <div className="grid gap-4 md:grid-cols-4">
          <Pick id="chart-sort" text="Sort by" value={draft.sort} values={options.sorts} onChange={(sort) => set({ sort })} />
          <div>
            <label className={label} htmlFor="chart-limit">
              Max rows (1 to 100)
            </label>
            <TextField
              id="chart-limit"
              type="number"
              min="1"
              max="100"
              className={field}
              value={draft.limit}
              onChange={(e) => set({ limit: e.target.value })}
            />
          </div>
        </div>
      )}

      <div className="flex gap-3">
        <button
          type="button"
          className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          disabled={!ready}
          onClick={onSubmit}
        >
          {submitLabel}
        </button>
        <button type="button" className="rounded px-4 py-2 text-sm text-gray-600 hover:bg-gray-100" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}