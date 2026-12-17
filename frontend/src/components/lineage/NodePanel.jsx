import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import { getTableStats } from '../../services/lineageService'
import { LAYER_INFO } from '../../utils/lineageLayout'

const TABLE_LAYERS = ['bronze', 'silver', 'gold']

function Row({ label, children }) {
  return (
    <div className="flex justify-between gap-3 py-1.5 text-sm border-b border-slate-100">
      <span className="text-slate-500">{label}</span>
      <span className="text-right text-slate-800 break-all">{children}</span>
    </div>
  )
}

// Side panel for the selected node: what it is, what feeds it, what reads it, and (for tables) live row counts
export default function NodePanel({ node, graph, onSelect, onClose }) {
  const navigate = useNavigate()
  const [stats, setStats] = useState({ key: null, data: null, error: '' })
  // A Silver table from another catalog is shown, but its row count is not read from here
  const isTable = TABLE_LAYERS.includes(node.layer) && !node.details?.external
  const key = node.id

  useEffect(() => {
    if (!isTable) return undefined
    let active = true
    getTableStats(node.layer, node.name)
      .then((data) => active && setStats({ key, data, error: '' }))
      .catch((e) => active && setStats({ key, data: null, error: e.message }))
    return () => {
      active = false
    }
  }, [key, isTable, node.layer, node.name])

  const info = LAYER_INFO[node.layer]
  const d = node.details ?? {}
  const name = (id) => graph.nodes.find((n) => n.id === id)
  const inputs = graph.edges.filter((e) => e.to === node.id).map((e) => name(e.from)).filter(Boolean)
  const outputs = graph.edges.filter((e) => e.from === node.id).map((e) => name(e.to)).filter(Boolean)
  const current = stats.key === key ? stats : { data: null, error: '' }
  const loading = isTable && !current.data && !current.error

  const links = (list) =>
    list.length ? (
      <div className="flex flex-wrap gap-1.5 justify-end">
        {list.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => onSelect(n.id)}
            className="rounded-full border px-2 py-0.5 text-xs hover:bg-slate-50"
            style={{ borderColor: LAYER_INFO[n.layer].color, color: LAYER_INFO[n.layer].color }}
          >
            {n.name}
          </button>
        ))}
      </div>
    ) : (
      <span className="text-slate-400">none</span>
    )

  return (
    <aside className="w-full lg:w-96 shrink-0 rounded-xl border border-slate-200 bg-white" aria-label="Node details">
      <div className="flex items-start justify-between px-5 py-4 border-b border-slate-100">
        <div>
          <p className="text-xs font-semibold uppercase" style={{ color: info.color }}>{info.label}</p>
          <h3 className="text-lg font-semibold text-slate-900 break-all">{node.name}</h3>
        </div>
        <button type="button" onClick={onClose} aria-label="Close details" className="p-1 text-slate-400 hover:text-slate-700">
          <X size={18} />
        </button>
      </div>

      <div className="px-5 py-3">
        {d.table && <Row label="Table"><code className="text-xs">{d.table}</code></Row>}
        {node.layer === 'source' && (
          <>
            <Row label="Type">{d.kind === 'api' ? 'API' : 'File upload'}</Row>
            <Row label="Uploads">{d.file_count ?? 0} ({d.file_type})</Row>
            <Row label="Last upload">{d.last_uploaded_at ? String(d.last_uploaded_at).slice(0, 19).replace('T', ' ') : '-'}</Row>
          </>
        )}
        {node.layer === 'bronze' && (
          <>
            <Row label="Format">{d.file_format ?? '-'}</Row>
            <Row label="Status">{d.enabled === false ? 'Disabled' : d.enabled ? 'Enabled' : 'Not registered'}</Row>
          </>
        )}
        {d.external && (
          <Row label="Catalog">
            {d.catalog} <span className="text-slate-500">(another catalog: its rules live there)</span>
          </Row>
        )}
        {node.layer === 'silver' && !d.external && (
          <>
            <Row label="Key columns">{(d.primary_keys ?? []).join(', ') || 'none'}</Row>
            <Row label="Quality checks">{d.checks ?? 0}</Row>
            {d.custom_sql && <Row label="Custom SQL">yes</Row>}
          </>
        )}
        {node.layer === 'dashboard' && <Row label="Charts">{(d.charts ?? []).join(', ') || 'none'}</Row>}

        {isTable && (
          <Row label="Rows">
            {loading ? 'loading…' : current.error ? <span className="text-amber-700">{current.error}</span> : current.data.row_count.toLocaleString()}
          </Row>
        )}
        <Row label="Fed by">{links(inputs)}</Row>
        <Row label="Feeds">{links(outputs)}</Row>

        {node.layer === 'gold' && d.sql && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-slate-600">Show SQL</summary>
            <pre className="mt-2 max-h-48 overflow-auto rounded bg-slate-900 p-3 text-xs text-slate-100 whitespace-pre-wrap">{d.sql}</pre>
          </details>
        )}

        {current.data?.rows?.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-medium text-slate-500 mb-1">Sample rows</p>
            <div className="max-h-56 overflow-auto rounded border">
              <table className="text-xs">
                <thead className="bg-slate-50">
                  <tr>{current.data.columns.map((c) => <th key={c} className="px-2 py-1 text-left font-medium whitespace-nowrap">{c}</th>)}</tr>
                </thead>
                <tbody>
                  {current.data.rows.map((r, i) => (
                    <tr key={i} className="border-t">
                      {current.data.columns.map((c) => <td key={c} className="px-2 py-1 whitespace-nowrap">{r[c] === null ? 'null' : String(r[c])}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!d.external && (
          <button
            type="button"
            onClick={() => navigate(info.page)}
            className="mt-4 w-full rounded-lg border border-indigo-200 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
          >
            Open {info.label} page
          </button>
        )}
      </div>
    </aside>
  )
}
