// Small helpers for the data profile panel

export const KIND_STYLE = {
  number: 'bg-sky-50 text-sky-700 border-sky-200',
  text: 'bg-slate-50 text-slate-700 border-slate-200',
  date: 'bg-violet-50 text-violet-700 border-violet-200',
  boolean: 'bg-teal-50 text-teal-700 border-teal-200',
}

export function formatNumber(value) {
  if (value === null || value === undefined) return '-'
  if (typeof value !== 'number') return String(value)
  return Math.abs(value) >= 1000 ? value.toLocaleString(undefined, { maximumFractionDigits: 0 }) : String(+value.toFixed(2))
}

// One short line per suggested rule, e.g. "trim · lower case · cast to date (yyyy-MM-dd)"
export function describeRule(rule = {}) {
  const parts = []
  if (rule.trim) parts.push('trim')
  if (rule.case) parts.push(`${rule.case} case`)
  if (rule.cast) parts.push(`cast to ${rule.cast}${rule.date_formats?.length ? ` (${rule.date_formats.join(', ')})` : ''}`)
  if (rule.fill_null !== undefined && rule.fill_null !== null) parts.push(`fill empty with '${rule.fill_null}'`)
  return parts.join(' · ')
}

export function countSuggestions(profile) {
  const cfg = profile?.silver_config ?? {}
  return (cfg.columns?.length ?? 0) + (cfg.expectations?.length ?? 0) + (cfg.primary_keys?.length ? 1 : 0)
}

export function columnsToShow(columns, onlyIssues) {
  return onlyIssues ? columns.filter((c) => c.issues.length || Object.keys(c.rule).length || c.checks.length) : columns
}
