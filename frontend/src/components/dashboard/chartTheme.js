// Shared chart styling. Categorical colours are used in this fixed order, never cycled.
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
export const SINGLE = SERIES[0] // one-series charts (bar, line) use slot 1
export const GRID = '#e5e7eb'
export const AXIS_TEXT = '#6b7280'
export const MAX_SLICES = 8 // more categories than colours fold into "Other"

const formatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 })

export const formatNumber = (value) => (value === null || value === undefined ? '–' : formatter.format(Number(value)))
export const formatAxis = (value) => compact.format(Number(value))

// Pie data: keep the 7 largest slices, fold the rest into "Other", and give each slice its colour
export function pieSlices(rows) {
  const sorted = [...rows].sort((a, b) => Number(b.value) - Number(a.value))
  const kept = sorted.length > MAX_SLICES ? sorted.slice(0, MAX_SLICES - 1) : sorted
  const rest = sorted.slice(kept.length)
  const slices = kept.map((r) => ({ label: String(r.label ?? 'null'), value: Number(r.value) }))
  if (rest.length) slices.push({ label: 'Other', value: rest.reduce((sum, r) => sum + Number(r.value), 0) })
  return slices.map((s, i) => ({ ...s, fill: SERIES[i] }))
}