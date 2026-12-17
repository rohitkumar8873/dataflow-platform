// Source names suggested from file names, shared by File Upload and the AI Pipeline Builder.

// A date at the end of a file name ("orders_2026-12-16", "sales 20261216") is a batch, not part of the source
const TRAILING_DATE = /[_\-\s.]*(\d{4}[-_.]?\d{2}[-_.]?\d{2})$/

// "Sales Report 2024.csv" -> "sales_report_2024", "orders_2026-12-16.csv" -> "orders"
export function suggestSourceName(filename) {
  let stem = filename.replace(/\.[^.]+$/, '')
  const undated = stem.replace(TRAILING_DATE, '')
  if (undated) stem = undated
  let name = stem
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!name) name = 'source'
  if (/^[0-9]/.test(name)) name = `src_${name}`
  return name.slice(0, 100)
}

export const fileExtension = (filename) =>
  filename.includes('.') ? filename.split('.').pop().toLowerCase() : ''

// The same file chosen twice (same name, size and date) is kept once
export const fileKey = (file) => `${file.name}|${file.size}|${file.lastModified}`

// Files that share a source name, in the order the names first appear: [{ sourceName, items }]
export function groupBySource(items) {
  const groups = new Map()
  for (const item of items) {
    const name = item.sourceName.trim().toLowerCase()
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(item)
  }
  return [...groups].map(([sourceName, group]) => ({ sourceName, items: group }))
}
