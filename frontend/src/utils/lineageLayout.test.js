import { describe, expect, it } from 'vitest'
import { LAYERS, connectedIds, layoutGraph, matchesSearch, shortName } from './lineageLayout'

const graph = {
  nodes: [
    { id: 'source:b', layer: 'source', name: 'b' },
    { id: 'source:a', layer: 'source', name: 'a' },
    { id: 'bronze:b', layer: 'bronze', name: 'b' },
    { id: 'bronze:a', layer: 'bronze', name: 'a' },
    { id: 'silver:a', layer: 'silver', name: 'a' },
    { id: 'gold:g', layer: 'gold', name: 'g' },
    { id: 'dashboard:d', layer: 'dashboard', name: 'd' },
  ],
  edges: [
    { from: 'source:a', to: 'bronze:a' },
    { from: 'source:b', to: 'bronze:b' },
    { from: 'bronze:a', to: 'silver:a' },
    { from: 'silver:a', to: 'gold:g' },
    { from: 'gold:g', to: 'dashboard:d' },
  ],
}

describe('layoutGraph', () => {
  it('puts each layer in its own column, left to right', () => {
    const { nodes, columns } = layoutGraph(graph)
    expect(columns.map((c) => c.layer)).toEqual(LAYERS)
    const x = (id) => nodes.find((n) => n.id === id).x
    expect(x('source:a')).toBeLessThan(x('bronze:a'))
    expect(x('gold:g')).toBeLessThan(x('dashboard:d'))
  })

  it('keeps a node on the same row as what feeds it', () => {
    const { nodes } = layoutGraph(graph)
    const y = (id) => nodes.find((n) => n.id === id).y
    expect(y('bronze:a')).toBe(y('source:a'))
    expect(y('bronze:b')).toBe(y('source:b'))
  })

  it('drops hidden layers and their edges', () => {
    const { nodes, edges } = layoutGraph(graph, ['bronze', 'silver'])
    expect(nodes.map((n) => n.layer)).not.toContain('source')
    expect(edges).toEqual([{ from: 'bronze:a', to: 'silver:a' }])
  })

  it('handles an empty graph', () => {
    expect(layoutGraph(null).nodes).toEqual([])
  })
})

describe('connectedIds', () => {
  it('finds everything upstream and downstream, but not side branches', () => {
    const ids = connectedIds(graph.edges, 'silver:a')
    expect([...ids].sort()).toEqual(['bronze:a', 'dashboard:d', 'gold:g', 'silver:a', 'source:a'])
    expect(ids.has('source:b')).toBe(false)
  })
})

describe('search and names', () => {
  it('matches by part of the name, any case', () => {
    expect(matchesSearch({ name: 'store_inventory' }, 'INVEN')).toBe(true)
    expect(matchesSearch({ name: 'orders' }, 'inv')).toBe(false)
    expect(matchesSearch({ name: 'orders' }, '  ')).toBe(true)
  })

  it('shortens long names', () => {
    expect(shortName('a_very_long_source_name_here', 10)).toBe('a_very_lo…')
  })
})
