// Turns an API response into a count, whatever its shape:
// a list -> its length; an object holding one list (e.g. {runs: [...]}) -> that list's length.
export function countOf(data) {
  if (Array.isArray(data)) return data.length
  if (data && typeof data === 'object') {
    const list = Object.values(data).find(Array.isArray)
    if (list) return list.length
  }
  return null
}

// The newest run's state from GET /api/monitoring/runs ({runs: [...]}, newest first)
export function latestRunState(data) {
  const runs = Array.isArray(data) ? data : data?.runs
  return runs?.[0]?.state ?? null
}