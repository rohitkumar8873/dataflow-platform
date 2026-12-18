// Helpers for the SQL Editor page: CSV, quick charts, quoting, and what is kept in this browser.

// A name as Databricks SQL wants it: `odd name` gets backticks, plain_names stay as they are
export const quoteName = (name) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `\`${String(name).replace(/`/g, '``')}\``)
export const fullName = (...parts) => parts.map(quoteName).join('.')

const csvCell = (value) => {
  if (value === null || value === undefined) return ''
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export const toCsv = (columns, rows) =>
  [columns.map((c) => csvCell(c.name)), ...rows.map((row) => row.map(csvCell))].map((line) => line.join(',')).join('\r\n')

export const isNumeric = (type) => /^(tinyint|smallint|int|bigint|float|double|decimal|integer|long|short|byte)/i.test(type || '')

// Rows for a quick chart: the value column summed per label, in first-seen order, at most 50 labels
export function chartRows(rows, labelIndex, valueIndex, max = 50) {
  const totals = new Map()
  for (const row of rows) {
    const label = row[labelIndex] === null ? 'null' : String(row[labelIndex])
    totals.set(label, (totals.get(label) ?? 0) + (Number(row[valueIndex]) || 0))
  }
  return [...totals].slice(0, max).map(([label, value]) => ({ label, value }))
}

// Sort rows by one column; numbers as numbers, nulls last
export function sortRows(rows, index, direction) {
  const sign = direction === 'desc' ? -1 : 1
  return [...rows].sort((a, b) => {
    const x = a[index]
    const y = b[index]
    if (x === y) return 0
    if (x === null || x === undefined) return 1
    if (y === null || y === undefined) return -1
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * sign
    return String(x).localeCompare(String(y), undefined, { numeric: true }) * sign
  })
}

// ---------- kept in this browser (localStorage): open tabs and the last 20 runs ----------
const TABS_KEY = 'dataflow.sqlEditor.tabs'
const HISTORY_KEY = 'dataflow.sqlEditor.history'
export const MAX_HISTORY = 20
export const STARTER_SQL = '-- Ctrl/Cmd + Enter runs the query (or only the selected part)\nSELECT *\nFROM samples.nyctaxi.trips\nLIMIT 100'

const read = (key, fallback) => {
  try {
    const value = JSON.parse(window.localStorage.getItem(key))
    return value ?? fallback
  } catch {
    return fallback
  }
}
const write = (key, value) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // storage full or blocked: the editor still works, it just won't remember
  }
}

export const newTab = (n, sql = STARTER_SQL) => ({ id: `t${Date.now()}${Math.random().toString(36).slice(2, 6)}`, title: `Query ${n}`, sql, savedName: null })

export function loadTabs() {
  const tabs = read(TABS_KEY, null)
  if (Array.isArray(tabs?.list) && tabs.list.length) return tabs
  const first = newTab(1)
  return { list: [first], active: first.id }
}
export const storeTabs = (tabs) => write(TABS_KEY, tabs)

export const loadHistory = () => read(HISTORY_KEY, [])
export function addHistory(entry) {
  const list = [entry, ...loadHistory().filter((h) => h.sql !== entry.sql)].slice(0, MAX_HISTORY)
  write(HISTORY_KEY, list)
  return list
}
