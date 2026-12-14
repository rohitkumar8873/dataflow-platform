// Converts between the Silver page's form state and the API's config JSON.
// The form keeps everything as simple strings/booleans so inputs stay easy to bind.
 
const splitList = (text) =>
  text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
 
function parseValueMap(text, column) {
  const map = {}
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    const i = line.indexOf('=')
    if (i < 1) throw new Error(`${column}: value map line "${line}" must look like FROM=TO`)
    map[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return map
}
 
// API config (or nothing) + Bronze columns -> form state, one rule row per Bronze column
export function formFromConfig(bronzeColumns, config) {
  const saved = Object.fromEntries((config?.columns || []).map((c) => [c.name, c]))
  return {
    primaryKeysText: (config?.primary_keys || []).join(', '),
    rules: bronzeColumns.map(({ name, type }) => {
      const s = saved[name] || {}
      return {
        name,
        type,
        trim: !!s.trim,
        case: s.case || '',
        valueMapText: Object.entries(s.value_map || {})
          .map(([k, v]) => `${k}=${v}`)
          .join('\n'),
        cast: s.cast || '',
        dateFormatsText: (s.date_formats || []).join(', '),
        fillNull: s.fill_null ?? '',
        renameTo: s.rename_to || '',
        drop: !!s.drop,
      }
    }),
    derived: (config?.derived_columns || []).map((d) => ({ ...d })),
    rowFilter: config?.row_filter || '',
    customSql: config?.custom_sql || '',
    expectations: (config?.expectations || []).map((e) => ({ ...e })),
  }
}
 
// Form state -> API config. Only columns that actually have a rule are sent.
export function configFromForm(form) {
  const columns = []
  for (const r of form.rules) {
    const rule = { name: r.name }
    if (r.trim) rule.trim = true
    if (r.case) rule.case = r.case
    const valueMap = parseValueMap(r.valueMapText, r.name)
    if (Object.keys(valueMap).length) rule.value_map = valueMap
    if (r.cast) rule.cast = r.cast
    const formats = splitList(r.dateFormatsText)
    if (formats.length) rule.date_formats = formats
    if (r.fillNull !== '') rule.fill_null = r.fillNull
    if (r.renameTo.trim()) rule.rename_to = r.renameTo.trim()
    if (r.drop) rule.drop = true
    if (Object.keys(rule).length > 1) columns.push(rule)
  }
  return {
    primary_keys: splitList(form.primaryKeysText),
    columns,
    derived_columns: form.derived.filter((d) => d.name.trim() || d.expression.trim()),
    row_filter: form.rowFilter.trim() || null,
    custom_sql: (form.customSql || '').trim() || null,
    expectations: form.expectations.filter((e) => e.name.trim() || e.condition.trim()),
  }
}
 
export const emptyDerived = () => ({ name: '', expression: '' })
export const emptyExpectation = () => ({ name: '', condition: '', action: 'warn' })
 