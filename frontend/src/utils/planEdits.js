// Small, pure edits to an AI plan. Each returns a new plan and keeps the parts that depend on each other valid:
// charts must use a Gold group-by column as dimension and a measure name as metric.

export const CHART_TYPES = ['bar', 'line', 'pie', 'table', 'kpi']

const clean = (text) =>
  String(text)
    .trim()
    .replace(/[^0-9a-zA-Z_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()

// "revenue by city" -> source_revenue_by_city (the prefix means a plan never overwrites another Gold table)
export function goldNameFor(sourceName, suffix) {
  const part = clean(suffix) || 'summary'
  return `${sourceName}_${part}`.slice(0, 100)
}

export const goldSuffix = (plan) => plan.gold_name.slice(plan.source_name.length + 1)

export function renameGold(plan, suffix) {
  const name = goldNameFor(plan.source_name, suffix)
  return { ...plan, gold_name: name, charts: plan.charts.map((c) => ({ ...c, table: name })) }
}

// ---------- Several sources (Phase 41) ----------
// A plan for several files: the top-level source_name, bronze_columns and silver are the Gold base source, and
// extra_sources holds the others ([{ source_name, bronze_columns, silver }]). Source 0 is the base, n the n-th extra.

export const planSources = (plan) => [
  { source_name: plan.source_name, bronze_columns: plan.bronze_columns, silver: plan.silver },
  ...(plan.extra_sources ?? []),
]

export const silverOf = (plan, sourceIndex = 0) => planSources(plan)[sourceIndex].silver

function withSilver(plan, sourceIndex, silver) {
  if (sourceIndex === 0) return { ...plan, silver }
  const extra = plan.extra_sources.map((s, i) => (i === sourceIndex - 1 ? { ...s, silver } : s))
  return { ...plan, extra_sources: extra }
}

// Remove item `index` from the source's silver[key] (columns, derived_columns or expectations)
export function removeSilverItem(plan, key, index, sourceIndex = 0) {
  const silver = silverOf(plan, sourceIndex)
  return withSilver(plan, sourceIndex, { ...silver, [key]: silver[key].filter((_, i) => i !== index) })
}

// The joins of the Gold table, as text: "orders.customer_id = customers.customer_id"
export function describeJoins(plan) {
  const joins = plan.gold.joins ?? []
  const tables = [plan.gold.base, ...joins.map((j) => j.source)]
  return joins.map((j) => `${j.how || 'left'} join ${j.source} on ${tables[j.left_table ?? 0]}.${j.left_key} = ${j.source}.${j.right_key}`)
}

// A chart whose dimension was removed becomes a KPI (one total) instead of disappearing
export function removeGroupBy(plan, column) {
  const groupBy = plan.gold.group_by.filter((c) => c !== column)
  const charts = plan.charts.map((c) => (c.dimension === column ? { ...c, type: 'kpi', dimension: null } : c))
  return { ...plan, gold: { ...plan.gold, group_by: groupBy }, charts }
}

// Keeps at least one measure, and at least one chart (a KPI of the first remaining measure)
export function removeMeasure(plan, name) {
  const measures = plan.gold.measures.filter((m) => m.name !== name)
  if (measures.length === 0) return plan
  let charts = plan.charts.filter((c) => c.metric !== name)
  if (charts.length === 0) {
    charts = [{ title: measures[0].name, type: 'kpi', table: plan.gold_name, dimension: null,
      metric: measures[0].name, agg: 'sum', sort: 'dimension', limit: 20 }]
  }
  return { ...plan, gold: { ...plan.gold, measures }, charts }
}

// Change a chart's title or type. Non-KPI charts need a dimension: use the first group-by column.
export function updateChart(plan, index, changes) {
  const charts = plan.charts.map((chart, i) => {
    if (i !== index) return chart
    const next = { ...chart, ...changes }
    if (next.type === 'kpi') next.dimension = null
    else if (!next.dimension) next.dimension = plan.gold.group_by[0] ?? null
    return next
  })
  return { ...plan, charts }
}

export const chartTypesFor = (plan) => (plan.gold.group_by.length ? CHART_TYPES : ['kpi'])

export function removeChart(plan, index) {
  if (plan.charts.length <= 1) return plan
  return { ...plan, charts: plan.charts.filter((_, i) => i !== index) }
}

// One line per Silver column rule, e.g. "city: trim, upper case" or "unit_price: cast to double, rename to price"
export function describeRule(rule) {
  const parts = []
  if (rule.drop) parts.push('drop')
  if (rule.trim) parts.push('trim')
  if (rule.case) parts.push(`${rule.case} case`)
  if (rule.cast) parts.push(`cast to ${rule.cast}`)
  if (rule.date_formats?.length) parts.push(`formats ${rule.date_formats.join(', ')}`)
  if (rule.fill_null != null) parts.push(`empty -> ${rule.fill_null}`)
  if (rule.value_map && Object.keys(rule.value_map).length) parts.push(`${Object.keys(rule.value_map).length} value mappings`)
  if (rule.rename_to) parts.push(`rename to ${rule.rename_to}`)
  return `${rule.name}: ${parts.join(', ') || 'keep as is'}`
}

// Why the plan can't be built yet, or null when it can
export function planProblem(plan) {
  if (plan.charts.some((c) => !c.title.trim())) return 'Every chart needs a title.'
  return null
}

// ---------- Full editors ("Add or change rules") ----------
export const AUDIT_COLUMNS = ['_source_file', '_file_modified_at', '_ingested_at'] // added by the Bronze pipeline

// Bronze columns with types for the Silver rule table: cleaned file columns (from the preview) + audit columns
export function bronzeColumnsFor(plan, preview, sourceIndex = 0) {
  const types = Object.fromEntries(preview.columns.map((c) => [clean(c.name) || 'column', c.type]))
  return planSources(plan)[sourceIndex].bronze_columns.map((name) => ({ name, type: types[name] || 'audit' }))
}

// Columns a source's Silver table will have (after drops, renames and derived columns), audit columns left out
export function silverOutputColumns(plan, sourceIndex = 0) {
  const { bronze_columns: bronze, silver } = planSources(plan)[sourceIndex]
  const rules = Object.fromEntries(silver.columns.map((r) => [r.name, r]))
  const out = []
  for (const name of bronze) {
    const rule = rules[name]
    if (rule?.drop) continue
    out.push(rule?.rename_to || name)
  }
  const all = [...out, ...silver.derived_columns.map((d) => d.name)]
  return all.filter((c) => !AUDIT_COLUMNS.includes(c))
}

// Columns the Gold table can group by and measure: the base source's, then each joined source's
export function goldColumns(plan) {
  const sources = planSources(plan)
  const indexOf = (name) => sources.findIndex((s) => s.source_name === name)
  const tables = [0, ...(plan.gold.joins ?? []).map((j) => indexOf(j.source)).filter((i) => i > 0)]
  return [...new Set(tables.flatMap((i) => silverOutputColumns(plan, i)))]
}

// A join key this source's Silver rules removed, or null
function missingJoinKey(plan, sourceIndex) {
  const name = planSources(plan)[sourceIndex].source_name
  const out = silverOutputColumns(plan, sourceIndex)
  const joins = plan.gold.joins ?? []
  const tables = [plan.gold.base, ...joins.map((j) => j.source)]
  for (const j of joins) {
    if (tables[j.left_table ?? 0] === name && !out.includes(j.left_key)) return j.left_key
    if (j.source === name && !out.includes(j.right_key)) return j.right_key
  }
  return null
}

// After Silver changes, keep only the Gold parts that still point to a Silver column
export function applySilver(plan, silver, sourceIndex = 0) {
  const next = withSilver(plan, sourceIndex, silver)
  const key = missingJoinKey(next, sourceIndex)
  if (key) throw new Error(`The Gold table joins on ${key}. Keep that column (same name) in these Silver rules.`)
  const usable = goldColumns(next)
  const groupBy = plan.gold.group_by.filter((c) => usable.includes(c))
  const measures = plan.gold.measures.filter((m) => usable.includes(m.column))
  if (measures.length === 0) {
    throw new Error('These Silver changes remove every column the Gold measures use. Change the Gold measures first.')
  }
  return applyGold(next, { groupBy, measures })
}

// New group-by columns and measures; charts that no longer fit are fixed (KPI) or removed
export function applyGold(plan, { groupBy, measures }) {
  const trimmed = measures.map((m) => ({ ...m, name: m.name.trim() }))
  if (trimmed.length === 0) throw new Error('Add at least one measure.')
  const names = trimmed.map((m) => m.name)
  if (names.some((n) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(n))) {
    throw new Error('Measure names must use letters, numbers and underscores, and not start with a number.')
  }
  if (new Set(names).size !== names.length) throw new Error('Two measures have the same name.')
  const clash = names.filter((n) => groupBy.includes(n))
  if (clash.length) throw new Error(`A measure has the same name as a group-by column: ${clash.join(', ')}.`)

  let charts = plan.charts
    .filter((c) => names.includes(c.metric))
    .map((c) => (c.dimension && !groupBy.includes(c.dimension) ? { ...c, type: 'kpi', dimension: null } : c))
  if (charts.length === 0) {
    charts = [{ title: names[0], type: 'kpi', table: plan.gold_name, dimension: null, metric: names[0],
      agg: 'sum', sort: 'dimension', limit: 20 }]
  }
  return { ...plan, gold: { ...plan.gold, group_by: groupBy, measures: trimmed }, charts }
}

// A blank chart for the chart editor (dimension '' means none, so the dropdowns always have a value)
export function newChartRow(plan) {
  const dim = plan.gold.group_by[0] || ''
  return { title: '', type: dim ? 'bar' : 'kpi', dimension: dim, metric: plan.gold.measures[0].name }
}

export const chartRows = (plan) => plan.charts.map((c) => ({ ...c, dimension: c.dimension || '' }))

// Chart editor rows -> chart specs for this plan's Gold table
export function applyCharts(plan, rows) {
  if (rows.length === 0) throw new Error('Keep at least one chart.')
  if (rows.length > 12) throw new Error('A dashboard can have at most 12 charts.')
  const charts = rows.map((row, i) => {
    const title = row.title.trim()
    if (!title) throw new Error(`Chart ${i + 1} needs a title.`)
    const kpi = row.type === 'kpi'
    const dimension = kpi ? null : row.dimension || plan.gold.group_by[0] || null
    if (!kpi && !dimension) throw new Error(`Chart ${i + 1}: a ${row.type} chart needs a group-by column in Gold.`)
    return { agg: 'sum', sort: kpi ? 'dimension' : 'value_desc', limit: 20, ...row, title, table: plan.gold_name,
      dimension }
  })
  return { ...plan, charts }
}
