// Convert between the chart form (draft) and the chart spec the API expects.

export const emptyChart = (tables) => ({
  title: '',
  type: 'bar',
  table: tables[0]?.name || '',
  dimension: '',
  metric: '',
  agg: 'sum',
  sort: 'dimension',
  limit: 20,
})

// The API wants null (not '') for "no dimension", and a number for limit
export const toSpec = (draft) => ({
  ...draft,
  title: draft.title.trim(),
  dimension: draft.type === 'kpi' || !draft.dimension ? null : draft.dimension,
  limit: Number(draft.limit) || 20,
})