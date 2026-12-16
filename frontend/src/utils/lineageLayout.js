// Pure helpers for the lineage graph: positions, highlighting and search. No React here, so they are easy to test.

export const LAYERS = ['source', 'bronze', 'silver', 'gold', 'dashboard']

export const LAYER_INFO = {
  source: { label: 'Sources', color: '#475569', fill: '#f1f5f9', page: '/sources' },
  bronze: { label: 'Bronze', color: '#b45309', fill: '#fef3c7', page: '/bronze' },
  silver: { label: 'Silver', color: '#64748b', fill: '#f8fafc', page: '/silver' },
  gold: { label: 'Gold', color: '#a16207', fill: '#fef9c3', page: '/gold' },
  dashboard: { label: 'Dashboards', color: '#4f46e5', fill: '#eef2ff', page: '/dashboards' },
}

export const SIZE = { colWidth: 230, nodeWidth: 180, nodeHeight: 46, rowGap: 66, top: 48, left: 24 }

// Places each node in its layer's column. Inside a column, nodes sit near the average row of what feeds them,
// which keeps most lines short and stops them crossing.
export function layoutGraph(graph, layers = LAYERS) {
  const nodes = (graph?.nodes ?? []).filter((n) => layers.includes(n.layer))
  const ids = new Set(nodes.map((n) => n.id))
  const edges = (graph?.edges ?? []).filter((e) => ids.has(e.from) && ids.has(e.to))
  const upstream = {}
  edges.forEach((e) => (upstream[e.to] ??= []).push(e.from))

  const row = {}
  const placed = []
  layers.forEach((layer, col) => {
    const inLayer = nodes.filter((n) => n.layer === layer)
    const score = (n) => {
      const rows = (upstream[n.id] ?? []).map((id) => row[id]).filter((r) => r !== undefined)
      return rows.length ? rows.reduce((a, b) => a + b, 0) / rows.length : Infinity
    }
    inLayer
      .map((n) => ({ n, s: score(n) }))
      .sort((a, b) => a.s - b.s || a.n.name.localeCompare(b.n.name))
      .forEach(({ n }, i) => {
        row[n.id] = i
        placed.push({
          ...n,
          x: SIZE.left + col * SIZE.colWidth,
          y: SIZE.top + i * SIZE.rowGap,
        })
      })
  })

  const tallest = Math.max(1, ...layers.map((l) => placed.filter((n) => n.layer === l).length))
  return {
    nodes: placed,
    edges,
    width: SIZE.left * 2 + (layers.length - 1) * SIZE.colWidth + SIZE.nodeWidth,
    height: SIZE.top + tallest * SIZE.rowGap,
    columns: layers.map((layer, col) => ({ layer, x: SIZE.left + col * SIZE.colWidth })),
  }
}

// Everything upstream and downstream of one node, including the node itself
export function connectedIds(edges, id) {
  if (!id) return null
  const seen = new Set([id])
  const walk = (start, from, to) => {
    const queue = [start]
    while (queue.length) {
      const current = queue.shift()
      edges.forEach((e) => {
        if (e[from] === current && !seen.has(e[to])) {
          seen.add(e[to])
          queue.push(e[to])
        }
      })
    }
  }
  walk(id, 'to', 'from') // upstream
  walk(id, 'from', 'to') // downstream
  return seen
}

export function matchesSearch(node, query) {
  const q = (query ?? '').trim().toLowerCase()
  return !q || node.name.toLowerCase().includes(q)
}

// A smooth left-to-right curve from the right edge of one node to the left edge of the next
export function edgePath(from, to) {
  const x1 = from.x + SIZE.nodeWidth
  const y1 = from.y + SIZE.nodeHeight / 2
  const x2 = to.x
  const y2 = to.y + SIZE.nodeHeight / 2
  const bend = Math.max(40, (x2 - x1) / 2)
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`
}

export function shortName(name, max = 22) {
  return name.length > max ? `${name.slice(0, max - 1)}…` : name
}
