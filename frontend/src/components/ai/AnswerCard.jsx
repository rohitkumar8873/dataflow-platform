// One question and its answer: the checked SQL (always visible) and the result rows.
const cell = (value) => {
  if (value === null || value === undefined) return <span className="text-gray-400">null</span>
  if (typeof value === 'number') return value.toLocaleString('en-IN', { maximumFractionDigits: 2 })
  return String(value)
}

export default function AnswerCard({ item }) {
  const { question, answer, error, loading } = item

  return (
    <div className="space-y-3 rounded-lg border bg-white p-4">
      <p className="font-medium text-gray-900">{question}</p>

      {loading && <p className="text-sm text-gray-400">Thinking and running the query…</p>}
      {error && <p className="whitespace-pre-wrap rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}

      {answer && (
        <>
          <div>
            <p className="mb-1 text-xs font-medium text-gray-500">SQL that ran (checked: read-only and row-limited)</p>
            <pre className="overflow-x-auto whitespace-pre-wrap rounded bg-gray-900 p-3 text-xs text-gray-100">{answer.sql}</pre>
          </div>
          <p className="text-xs text-gray-500">
            {answer.row_count} row{answer.row_count === 1 ? '' : 's'}
          </p>
          {answer.columns.length > 0 && answer.rows.length > 0 && (
            <div className="max-h-80 overflow-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-gray-600">
                    {answer.columns.map((c) => (
                      <th key={c} className="px-2 py-1 font-medium">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {answer.rows.map((row, i) => (
                    <tr key={i} className="border-b last:border-0">
                      {answer.columns.map((c) => (
                        <td key={c} className="px-2 py-1 tabular-nums">
                          {cell(row[c])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}