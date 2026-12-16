import { useState } from 'react'
import { AlertTriangle, Sparkles } from 'lucide-react'
import { KIND_STYLE, columnsToShow, countSuggestions, describeRule, formatNumber } from '../../utils/profileFormat'

function Kpi({ label, value, note, warn }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${warn ? 'text-amber-600' : 'text-slate-900'}`}>{value}</p>
      {note && <p className="text-xs text-slate-500">{note}</p>}
    </div>
  )
}

const rangeLabel = (b) => (b.from === b.to ? formatNumber(b.from) : `${formatNumber(b.from)} – ${formatNumber(b.to)}`)

// Bars for a number column; hover a bar to read its range and count
function Histogram({ bins }) {
  const [hover, setHover] = useState(null)
  const max = Math.max(1, ...bins.map((b) => b.count))
  const shown = hover === null ? null : bins[hover]
  return (
    <div>
      <div className="flex h-14 items-end gap-0.5" onMouseLeave={() => setHover(null)}>
        {bins.map((b, i) => (
          <div
            key={i}
            role="img"
            aria-label={`${rangeLabel(b)}: ${b.count} rows`}
            onMouseEnter={() => setHover(i)}
            className={`flex-1 rounded-t ${hover === i ? 'bg-sky-600' : 'bg-sky-300'}`}
            style={{ height: `${Math.max(4, (b.count / max) * 100)}%` }}
          />
        ))}
      </div>
      <p className="mt-1 h-4 text-xs text-slate-500 tabular-nums">
        {shown ? `${rangeLabel(shown)}: ${shown.count} rows` : 'Hover a bar'}
      </p>
    </div>
  )
}

function TopValues({ values, total }) {
  return (
    <ul className="space-y-1">
      {values.map((v) => (
        <li key={v.value} className="text-xs">
          <div className="flex justify-between gap-2">
            <span className="truncate font-mono text-slate-700" title={v.value}>{JSON.stringify(v.value)}</span>
            <span className="tabular-nums text-slate-500">{v.count}</span>
          </div>
          <div className="mt-0.5 h-1.5 rounded bg-slate-100">
            <div className="h-1.5 rounded bg-slate-400" style={{ width: `${(v.count / Math.max(1, total)) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

function ColumnCard({ col, rows }) {
  const filled = 100 - col.null_pct
  const rule = describeRule(col.rule)
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900" title={col.name}>{col.name}</p>
          {col.bronze_name !== col.name && <p className="truncate font-mono text-xs text-slate-500">→ {col.bronze_name}</p>}
        </div>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${KIND_STYLE[col.kind] ?? KIND_STYLE.text}`}>{col.kind}</span>
      </div>

      <div>
        <div className="flex justify-between text-xs text-slate-500">
          <span>{filled.toFixed(1)}% filled</span>
          <span>{col.distinct.toLocaleString()} distinct</span>
        </div>
        <div className="mt-1 h-1.5 rounded bg-red-100" aria-label={`${filled.toFixed(1)}% filled`}>
          <div className="h-1.5 rounded bg-emerald-500" style={{ width: `${filled}%` }} />
        </div>
      </div>

      {col.kind === 'number' && (
        <>
          <p className="text-xs text-slate-600 tabular-nums">
            min {formatNumber(col.min)} · avg {formatNumber(col.mean)} · max {formatNumber(col.max)}
          </p>
          {col.histogram?.length > 0 && <Histogram bins={col.histogram} />}
        </>
      )}
      {col.kind === 'text' && col.top_values?.length > 0 && <TopValues values={col.top_values} total={rows} />}
      {col.kind === 'date' && (
        <p className="text-xs text-slate-600">{String(col.min ?? '-').slice(0, 10)} → {String(col.max ?? '-').slice(0, 10)}</p>
      )}

      {col.issues.length > 0 && (
        <ul className="space-y-0.5">
          {col.issues.map((issue) => (
            <li key={issue} className="flex gap-1 text-xs text-amber-700">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /> {issue}
            </li>
          ))}
        </ul>
      )}
      {(rule || col.checks.length > 0) && (
        <p className="rounded bg-violet-50 px-2 py-1 text-xs text-violet-700">
          Suggested: {[rule, ...col.checks.map((c) => `check ${c.condition}`)].filter(Boolean).join(' · ')}
        </p>
      )}
    </div>
  )
}

// The whole profile: summary numbers, the suggested Silver rules, then one card per column
export default function DataProfile({ profile, footer }) {
  const [onlyIssues, setOnlyIssues] = useState(false)
  const columns = columnsToShow(profile.columns, onlyIssues)
  const suggestions = countSuggestions(profile)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Rows" value={profile.rows.toLocaleString()} note={profile.truncated ? 'first rows only' : 'whole file'} />
        <Kpi label="Columns" value={profile.column_count} note={profile.key_column ? `key: ${profile.key_column}` : 'no single key column'} />
        <Kpi label="Duplicate rows" value={profile.duplicate_rows} warn={profile.duplicate_rows > 0} note="exact copies" />
        <Kpi label="Completeness" value={`${profile.completeness_pct}%`} warn={profile.completeness_pct < 100} note="cells that are filled" />
      </div>

      {suggestions > 0 && (
        <div className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">
          <p className="flex items-center gap-1.5 font-medium">
            <Sparkles className="h-4 w-4" /> {suggestions} suggested Silver rule(s)
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
            {profile.reasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
          {footer && <div className="mt-2 text-xs">{footer}</div>}
        </div>
      )}

      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
        Only columns with issues
      </label>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {columns.map((col) => <ColumnCard key={col.name} col={col} rows={profile.rows} />)}
      </div>
      {columns.length === 0 && <p className="text-sm text-slate-500">No issues found in any column.</p>}
    </div>
  )
}
