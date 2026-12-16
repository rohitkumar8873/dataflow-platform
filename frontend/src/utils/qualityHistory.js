// Pure helpers for the Data Quality page, kept out of React so they are easy to test.
import { formatTime } from './monitoringFormat'

export const ACTION_STYLE = {
  warn: 'bg-amber-50 text-amber-800 ring-amber-200',
  drop: 'bg-red-50 text-red-700 ring-red-200',
  quarantine: 'bg-violet-50 text-violet-700 ring-violet-200',
}

// One row per run for the bar chart; `index` lets a click on a bar select that run
export function runRows(runs) {
  return runs.map((r, index) => {
    const checked = r.failed_records + r.passed_records
    return {
      index,
      label: formatTime(r.started_at),
      failed: r.failed_records,
      warned: r.warned_records,
      dropped: r.dropped_records,
      passRate: checked ? Math.round((10000 * r.passed_records) / checked) / 100 : null,
    }
  })
}

// The value of one check at one run (null when the check didn't run then)
export const pointAt = (check, runIndex) => check.series[runIndex] ?? null

export function filterChecks(checks, { query = '', table = '', onlyFailing = false, runIndex }) {
  const q = query.trim().toLowerCase()
  return checks.filter((c) => {
    if (table && c.table !== table) return false
    if (q && !`${c.table} ${c.check}`.toLowerCase().includes(q)) return false
    if (onlyFailing && !(pointAt(c, runIndex)?.failed > 0)) return false
    return true
  })
}

// Change in failed rows from the run before `runIndex` (skipping runs where the check didn't run)
export function changeAt(check, runIndex) {
  const now = pointAt(check, runIndex)
  if (!now) return { trend: 'absent', change: null }
  const before = check.series.slice(0, runIndex).filter(Boolean).pop()
  if (!before) return { trend: 'new', change: null }
  const change = now.failed - before.failed
  return { trend: change > 0 ? 'up' : change < 0 ? 'down' : 'same', change }
}

export const TREND_TEXT = {
  up: (n) => `▲ ${n} more`,
  down: (n) => `▼ ${Math.abs(n)} fewer`,
  same: () => 'no change',
  new: () => 'first run',
  absent: () => 'not run',
}

// SVG points for a sparkline of failed rows, 0 at the bottom. Missing runs are skipped.
export function sparkPoints(series, width = 120, height = 28) {
  const max = Math.max(1, ...series.map((p) => p?.failed ?? 0))
  const step = series.length > 1 ? width / (series.length - 1) : 0
  return series
    .map((p, i) => (p ? { x: Math.round(i * step * 10) / 10, y: Math.round((height - 2 - (p.failed / max) * (height - 4)) * 10) / 10, i } : null))
    .filter(Boolean)
}

export const tablesOf = (checks) => [...new Set(checks.map((c) => c.table))].sort()
