// Shows a Gold dry run: the generated SQL, the row count and the sample rows.
export default function GoldPreview({ result }) {
  const columns = result.rows.length ? Object.keys(result.rows[0]) : []

  return (
    <div className="space-y-4">
      <p className="text-sm">
        <span className="text-2xl font-semibold">{result.row_count}</span> rows in the Gold table
        {result.row_count > result.rows.length && ` (showing the first ${result.rows.length})`}
      </p>

      <details className="rounded border bg-gray-50 p-2 text-xs">
        <summary className="cursor-pointer font-medium">Generated SQL</summary>
        <pre className="mt-2 whitespace-pre-wrap break-all">{result.sql}</pre>
      </details>

      {columns.length > 0 && (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                {columns.map((c) => (
                  <th key={c} className="px-2 py-1 font-medium">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, i) => (
                <tr key={i} className="border-b last:border-0">
                  {columns.map((c) => (
                    <td key={c} className="px-2 py-1">
                      {row[c] === null ? <span className="text-gray-400">null</span> : String(row[c])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}