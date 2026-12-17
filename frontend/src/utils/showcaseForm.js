// Helpers for the Showcase page: merge drafts into empty boxes only, and spot unsaved edits.

export function fillEmpty(sections, drafts) {
  const next = { ...sections }
  let filled = 0
  for (const [key, text] of Object.entries(drafts || {})) {
    if (!(next[key] || '').trim() && (text || '').trim()) {
      next[key] = text
      filled += 1
    }
  }
  return { sections: next, filled }
}

export const emptyError = () => ({ problem: '', cause: '', fix: '' })

export function isDirty(saved, sections, errors) {
  if (!saved) return false
  const keys = new Set([...Object.keys(saved.sections || {}), ...Object.keys(sections)])
  for (const key of keys) if ((saved.sections?.[key] || '') !== (sections[key] || '')) return true
  const clean = (list) => JSON.stringify(list.filter((e) => e.problem.trim()))
  return clean(saved.errors || []) !== clean(errors)
}
