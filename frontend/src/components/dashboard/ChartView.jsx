import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { AXIS_TEXT, GRID, SINGLE, formatAxis, formatNumber, pieSlices } from './chartTheme'

const axisProps = { tick: { fill: AXIS_TEXT, fontSize: 12 }, axisLine: false, tickLine: false }
const tooltipProps = { formatter: (v) => formatNumber(v), cursor: { fill: 'rgba(0,0,0,0.04)' } }

// The rows of any chart, as a plain table (also used as the accessible "table view")
export function DataTable({ rows, metricLabel }) {
  return (
    <div className="max-h-72 overflow-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b text-left text-gray-600">
            <th className="px-2 py-1 font-medium">Label</th>
            <th className="px-2 py-1 text-right font-medium">{metricLabel}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b last:border-0">
              <td className="px-2 py-1">{r.label === null ? 'null' : String(r.label)}</td>
              <td className="px-2 py-1 text-right tabular-nums">{formatNumber(r.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// Draws one chart from rows shaped { label, value } (a KPI has only { value })
export default function ChartView({ chart, rows }) {
  const metricLabel = `${chart.agg}(${chart.metric})`
  const data = rows.map((r) => ({ label: r.label === null ? 'null' : String(r.label), value: Number(r.value) }))

  if (chart.type === 'kpi') {
    return (
      <div className="py-6">
        <p className="text-4xl font-semibold tabular-nums text-gray-900">{formatNumber(rows[0]?.value)}</p>
        <p className="mt-1 text-sm text-gray-500">{metricLabel}</p>
      </div>
    )
  }

  if (rows.length === 0) return <p className="py-6 text-sm text-gray-500">No rows.</p>

  if (chart.type === 'table') return <DataTable rows={rows} metricLabel={metricLabel} />

  if (chart.type === 'pie') {
    return (
      <ResponsiveContainer width="100%" height={280}>
        <PieChart>
          <Pie
            data={pieSlices(rows)}
            dataKey="value"
            nameKey="label"
            innerRadius="55%"
            outerRadius="85%"
            stroke="#ffffff"
            strokeWidth={2}
          />
          <Tooltip formatter={(v) => formatNumber(v)} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    )
  }

  if (chart.type === 'line') {
    return (
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis tickFormatter={formatAxis} width={56} {...axisProps} />
          <Tooltip {...tooltipProps} cursor={{ stroke: GRID }} />
          <Line
            type="monotone"
            dataKey="value"
            name={metricLabel}
            stroke={SINGLE}
            strokeWidth={2}
            dot={{ r: 4, fill: SINGLE, stroke: '#ffffff', strokeWidth: 2 }}
            activeDot={{ r: 6 }}
          />
        </LineChart>
      </ResponsiveContainer>
    )
  }

  // bar (default)
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis tickFormatter={formatAxis} width={56} {...axisProps} />
        <Tooltip {...tooltipProps} />
        <Bar dataKey="value" name={metricLabel} fill={SINGLE} radius={[4, 4, 0, 0]} maxBarSize={48} />
      </BarChart>
    </ResponsiveContainer>
  )
}