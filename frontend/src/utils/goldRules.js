// Convert between the Gold config the API expects and the form state the page edits.

export const emptyMeasure = (column = '') => ({ name: '', func: 'count', column })

export const emptyForm = () => ({
  name: '',
  base: '',
  useJoin: false,
  join: { source: '', left_key: '', right_key: '', how: 'left' },
  groupBy: [],
  measures: [],
  filter: '',
})

export function formFromConfig(name, config) {
  return {
    name,
    base: config.base,
    useJoin: !!config.join,
    join: config.join || emptyForm().join,
    groupBy: config.group_by || [],
    measures: (config.measures || []).map((m) => ({ ...m })),
    filter: config.filter || '',
  }
}

export function configFromForm(form) {
  return {
    base: form.base,
    join: form.useJoin ? form.join : null,
    group_by: form.groupBy,
    measures: form.measures.map((m) => ({ ...m, name: m.name.trim() })),
    filter: form.filter.trim() || null,
  }
}