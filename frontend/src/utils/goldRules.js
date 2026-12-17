// Convert between the Gold config the API expects and the form state the page edits.

export const MAX_JOINS = 5

export const emptyMeasure = (column = '') => ({ name: '', func: 'count', column })

// One join: a Silver table from any catalog ('' = this project's), keyed on the base table (left_table 0)
// or on an earlier join (left_table n = the n-th join)
export const emptyJoin = () => ({
  source: '', catalog: '', left_table: 0, left_key: '', right_key: '', how: 'left', ignore_case: false,
})

export const emptyForm = () => ({
  name: '',
  base: '',
  baseCatalog: '', // '' = this project's catalog
  joins: [],
  groupBy: [],
  measures: [],
  filter: '',
  customSql: '',
})

// Older configs have one `join`; newer ones a `joins` list
const joinsOf = (config) => (config.joins?.length ? config.joins : config.join ? [config.join] : [])

export function formFromConfig(name, config) {
  return {
    name,
    base: config.base,
    baseCatalog: config.base_catalog || '',
    joins: joinsOf(config).map((j) => ({ ...emptyJoin(), ...j, catalog: j.catalog || '', left_table: j.left_table || 0 })),
    groupBy: config.group_by || [],
    measures: (config.measures || []).map((m) => ({ ...m })),
    filter: config.filter || '',
    customSql: config.custom_sql || '',
  }
}

export function configFromForm(form) {
  return {
    base: form.base,
    base_catalog: form.baseCatalog || null,
    join: null,
    joins: form.joins.map((j) => ({ ...j, catalog: j.catalog || null, left_table: Number(j.left_table) || 0 })),
    group_by: form.groupBy,
    measures: form.measures.map((m) => ({ ...m, name: m.name.trim() })),
    filter: form.filter.trim() || null,
    custom_sql: (form.customSql || '').trim() || null,
  }
}

// Label of a table in the form: "orders", or "demo1.customers" for another catalog
export const tableLabel = (name, catalog) => (catalog ? `${catalog}.${name}` : name)

// After removing join `index`, later joins that keyed on it fall back to the base table
export function removeJoin(joins, index) {
  const number = index + 1
  return joins
    .filter((_, i) => i !== index)
    .map((j) =>
      j.left_table === number
        ? { ...j, left_table: 0, left_key: '' }
        : j.left_table > number
          ? { ...j, left_table: j.left_table - 1 }
          : j,
    )
}
