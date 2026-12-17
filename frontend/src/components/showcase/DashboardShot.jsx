import ChartView from '../dashboard/ChartView'

// One saved dashboard as a picture: every chart with live data, two per row, without the edit buttons
export default function DashboardShot({ name, charts, results }) {
  return (
    <div className="bg-slate-50 p-6" style={{ width: 1200 }}>
      <p className="text-xl font-semibold text-slate-900">Dashboard: {name}</p>
      <div className="mt-4 grid grid-cols-2 gap-4">
        {charts.map((chart, i) => {
          const { rows, error } = results[i] || {}
          return (
            <div key={`${chart.title}-${i}`} className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="font-semibold text-gray-900">{chart.title}</p>
              <p className="mb-2 text-xs text-gray-500">
                {chart.table}
                {chart.dimension ? ` · by ${chart.dimension}` : ''}
              </p>
              {rows ? <ChartView chart={chart} rows={rows} /> : <p className="py-6 text-sm text-red-700">{error || 'No data.'}</p>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
