import { LAYER_INFO, SIZE, edgePath, shortName } from '../../utils/lineageLayout'

// Draws the laid-out graph as SVG. Hover or select a node to light up its whole path.
export default function LineageGraph({ layout, active, selectedId, searchHits, zoom, onHover, onSelect }) {
  const byId = Object.fromEntries(layout.nodes.map((n) => [n.id, n]))
  const lit = (id) => !active || active.has(id)

  return (
    <svg
      // At 100% or less the graph shrinks to fit its box (e.g. when the details panel opens); zoom in to scroll
      style={{ width: layout.width * zoom, maxWidth: zoom <= 1 ? '100%' : 'none', height: 'auto' }}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      role="group"
      aria-label="Data lineage graph"
      className="block"
    >
      {layout.columns.map((c) => (
        <text key={c.layer} x={c.x} y={22} className="text-[12px] font-semibold uppercase" fill={LAYER_INFO[c.layer].color}>
          {LAYER_INFO[c.layer].label}
        </text>
      ))}

      {layout.edges.map((e) => {
        const on = lit(e.from) && lit(e.to)
        return (
          <path
            key={`${e.from}>${e.to}`}
            d={edgePath(byId[e.from], byId[e.to])}
            fill="none"
            stroke={on && active ? LAYER_INFO[byId[e.to].layer].color : '#cbd5e1'}
            strokeWidth={on && active ? 2.5 : 1.5}
            opacity={on ? 1 : 0.25}
            className="transition-all duration-200"
          />
        )
      })}

      {layout.nodes.map((n) => {
        const info = LAYER_INFO[n.layer]
        const disabled = n.details?.enabled === false
        const selected = n.id === selectedId
        const hit = searchHits?.has(n.id)
        return (
          <g
            key={n.id}
            transform={`translate(${n.x}, ${n.y})`}
            role="button"
            tabIndex={0}
            aria-label={`${info.label} ${n.name}`}
            aria-pressed={selected}
            className="cursor-pointer outline-none"
            opacity={lit(n.id) ? 1 : 0.3}
            onMouseEnter={() => onHover(n.id)}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(n.id)}
            onBlur={() => onHover(null)}
            onClick={() => onSelect(n.id)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(n.id))}
          >
            <title>{`${info.label}: ${n.name}${n.details?.external ? ' (from another catalog)' : ''}`}</title>
            <rect
              width={SIZE.nodeWidth}
              height={SIZE.nodeHeight}
              rx={10}
              fill={info.fill}
              stroke={selected || hit ? '#4f46e5' : info.color}
              strokeWidth={selected ? 3 : hit ? 2.5 : 1.5}
              strokeDasharray={disabled ? '5 4' : n.details?.external ? '2 3' : undefined}
            />
            <circle cx={16} cy={SIZE.nodeHeight / 2} r={5} fill={info.color} />
            <text x={30} y={20} className="text-[13px] font-medium" fill="#0f172a">
              {shortName(n.name)}
            </text>
            <text x={30} y={36} className="text-[11px]" fill="#64748b">
              {subtitle(n)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function subtitle(n) {
  const d = n.details ?? {}
  if (n.layer === 'source') return `${d.kind === 'api' ? 'API' : 'file'} · ${d.file_count ?? 0} upload(s)`
  if (n.layer === 'bronze') return `${d.file_format ?? '?'}${d.enabled === false ? ' · disabled' : ''}`
  if (n.layer === 'silver' && d.external) return `other catalog: ${d.catalog}`
  if (n.layer === 'silver') return d.checks !== undefined ? `${d.checks} check(s)` : 'no rules saved'
  if (n.layer === 'gold') return d.sql ? (d.custom_sql ? 'custom SQL' : 'form rules') : 'not saved'
  if (n.layer === 'dashboard') return `${(d.charts ?? []).length} chart(s)`
  return ''
}
