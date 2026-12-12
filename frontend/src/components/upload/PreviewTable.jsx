// Generic table: columns = [{ name, type }], rows = [{ column_name: value }]
function PreviewTable({ columns, rows }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="min-w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-500">
          <tr>
            {columns.map((col) => (
              <th key={col.name} className="whitespace-nowrap px-3 py-2 font-medium">
                {col.name}
                {col.type && <span className="ml-1 font-mono text-slate-400">{col.type}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row, index) => (
            <tr key={index}>
              {columns.map((col) => (
                <td key={col.name} className="whitespace-nowrap px-3 py-2 text-slate-700">
                  {row[col.name] === null || row[col.name] === undefined ? (
                    <span className="italic text-slate-400">null</span>
                  ) : (
                    String(row[col.name])
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default PreviewTable