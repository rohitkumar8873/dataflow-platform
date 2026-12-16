import { useEffect, useMemo, useState } from 'react'
import { Maximize2, RefreshCw, Search, ZoomIn, ZoomOut } from 'lucide-react'
import LineageGraph from '../components/lineage/LineageGraph'
import NodePanel from '../components/lineage/NodePanel'
import { getLineage } from '../services/lineageService'
import { LAYERS, LAYER_INFO, connectedIds, layoutGraph, matchesSearch } from '../utils/lineageLayout'

const ZOOM_MIN = 0.5
const ZOOM_MAX = 1.6

export default function LineagePage() {
  const [state, setState] = useState({ loading: true, graph: null, error: '' })
  const [shown, setShown] = useState(LAYERS)
  const [query, setQuery] = useState('')
  const [hovered, setHovered] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [zoom, setZoom] = useState(1)

  const load = () => {
    setState((s) => ({ ...s, loading: true, error: '' }))
    getLineage()
      .then((graph) => setState({ loading: false, graph, error: '' }))
      .catch((e) => setState((s) => ({ ...s, loading: false, error: e.message })))
  }
  // Once on open; the Refresh button calls load() again
  useEffect(() => {
    let active = true
    getLineage()
      .then((graph) => active && setState({ loading: false, graph, error: '' }))
      .catch((e) => active && setState((s) => ({ ...s, loading: false, error: e.message })))
    return () => {
      active = false
    }
  }, [])

  const graph = state.graph
  const layout = useMemo(() => layoutGraph(graph, shown), [graph, shown])
  const searchHits = useMemo(
    () => (query.trim() ? new Set(layout.nodes.filter((n) => matchesSearch(n, query)).map((n) => n.id)) : null),
    [layout, query],
  )
  // Hover wins; otherwise the selected node; otherwise everything a search hit touches
  const active = useMemo(() => {
    const focus = hovered ?? selectedId
    if (focus) return connectedIds(layout.edges, focus)
    if (!searchHits) return null
    const all = new Set()
    searchHits.forEach((id) => connectedIds(layout.edges, id).forEach((x) => all.add(x)))
    return all
  }, [hovered, selectedId, searchHits, layout])

  const selected = graph?.nodes.find((n) => n.id === selectedId)
  const counts = Object.fromEntries(LAYERS.map((l) => [l, (graph?.nodes ?? []).filter((n) => n.layer === l).length]))
  const toggle = (layer) =>
    setShown((s) => (s.includes(layer) ? s.filter((l) => l !== layer) : LAYERS.filter((l) => s.includes(l) || l === layer)))
  const zoomBy = (step) => setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((z + step) * 10) / 10)))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">
            How data flows from each source through Bronze, Silver and Gold into dashboards. Hover a box to trace its
            path, click it for details.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={state.loading}
          className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={16} className={state.loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {LAYERS.map((layer) => {
          const on = shown.includes(layer)
          return (
            <button
              key={layer}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(layer)}
              className={`rounded-full border px-3 py-1 text-sm ${on ? 'bg-white' : 'bg-slate-100 text-slate-400 line-through'}`}
              style={on ? { borderColor: LAYER_INFO[layer].color, color: LAYER_INFO[layer].color } : undefined}
            >
              {LAYER_INFO[layer].label} · {counts[layer]}
            </button>
          )
        })}
        <label className="ml-auto flex items-center gap-2 rounded-lg border bg-white px-3 py-1.5">
          <Search size={16} className="text-slate-400" />
          <input
            aria-label="Find a table"
            placeholder="Find a table…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-44 text-sm outline-none"
          />
        </label>
        <div className="flex items-center rounded-lg border bg-white">
          <button type="button" aria-label="Zoom out" onClick={() => zoomBy(-0.1)} className="p-2 hover:bg-slate-50"><ZoomOut size={16} /></button>
          <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
          <button type="button" aria-label="Zoom in" onClick={() => zoomBy(0.1)} className="p-2 hover:bg-slate-50"><ZoomIn size={16} /></button>
          <button type="button" aria-label="Reset zoom" onClick={() => setZoom(1)} className="p-2 hover:bg-slate-50"><Maximize2 size={16} /></button>
        </div>
      </div>

      {state.error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      {graph?.warnings?.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Some parts could not be read: {graph.warnings.join(' · ')}
        </div>
      )}

      {state.loading && !graph && <p className="text-sm text-slate-500">Reading the metadata tables…</p>}
      {graph && graph.nodes.length === 0 && (
        <p className="rounded-lg border bg-white p-6 text-sm text-slate-600">
          Nothing to show yet. Upload a file on File Upload and register it on the Bronze page, then come back here.
        </p>
      )}

      {graph && graph.nodes.length > 0 && (
        <div className="flex flex-col gap-4 lg:flex-row">
          <div className="min-w-0 flex-1 overflow-auto rounded-xl border border-slate-200 bg-white p-2" onClick={(e) => e.target.tagName === 'svg' && setSelectedId(null)}>
            <LineageGraph
              layout={layout}
              active={active}
              selectedId={selectedId}
              searchHits={searchHits}
              zoom={zoom}
              onHover={setHovered}
              onSelect={(id) => setSelectedId((cur) => (cur === id ? null : id))}
            />
            {searchHits && searchHits.size === 0 && <p className="p-2 text-sm text-slate-500">No table matches “{query}”.</p>}
          </div>
          {selected && (
            <NodePanel node={selected} graph={graph} onSelect={setSelectedId} onClose={() => setSelectedId(null)} />
          )}
        </div>
      )}

      <p className="text-xs text-slate-500">
        A dashed box is a disabled Bronze source. Lineage is read from the app's own metadata, so a table appears
        here as soon as its rules are saved, even before the pipeline has built it.
      </p>
    </div>
  )
}
