// Shows the dry-run result: row counts, failing rows per check, and sample rows.
const ACTION_TEXT = {
  warn: 'kept, counted as a warning',
  drop: 'removed from Silver',
  quarantine: 'moved to the quarantine table',
}

const formatCell = (value) => (value === null || value === undefined ? '—' : String(value))

export default function PreviewResults({ result }) {
  const stats = [
    ['Bronze rows', result.total_rows],
    ['Duplicates removed', result.duplicates_removed],
    ['Filtered out', result.filtered_out],
    ['Rows after rules', result.final_rows],
  ]

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded border bg-gray-50 p-3">
            <div className="text-xs text-gray-500">{label}</div>
            <div className="text-2xl font-semibold">{value}</div>
          </div>
        ))}
      </div>

      {result.expectations.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-semibold">Checks</h3>
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b text-left text-gray-500">
                <th className="py-1 pr-3">Check</th>
                <th className="py-1 pr-3">Condition</th>
                <th className="py-1 pr-3">Action</th>
                <th className="py-1 pr-3">Failing rows</th>
              </tr>
            </thead>
            <tbody>
              {result.expectations.map((e) => (
                <tr key={e.name} className="border-b">
                  <td className="py-1 pr-3 font-medium">{e.name}</td>
                  <td className="py-1 pr-3 font-mono text-xs">{e.condition}</td>
                  <td className="py-1 pr-3">
                    {e.action} <span className="text-xs text-gray-400">({ACTION_TEXT[e.action] || e.action})</span>
                  </td>
                  <td className={`py-1 pr-3 font-semibold ${e.failing_rows ? 'text-amber-600' : 'text-green-600'}`}>
                    {e.failing_rows}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-xs text-gray-500">
            Drop and quarantine checks remove their failing rows when the pipeline runs.
          </p>
        </div>
      )}

      <div>
        <h3 className="mb-1 text-sm font-semibold">Sample rows ({result.rows.length})</h3>
        <div className="overflow-x-auto rounded border">
          <table className="min-w-full text-xs">
            <thead className="bg-gray-50">
              <tr>
                {result.columns.map((c) => (
                  <th key={c} className="whitespace-nowrap border-b px-2 py-1 text-left">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, i) => (
                <tr key={i} className="border-b">
                  {result.columns.map((c) => (
                    <td key={c} className="whitespace-nowrap px-2 py-1">
                      {formatCell(row[c])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}