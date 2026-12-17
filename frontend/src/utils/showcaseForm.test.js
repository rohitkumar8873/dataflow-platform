import { describe, expect, it } from 'vitest'
import { emptyError, fillEmpty, isDirty } from './showcaseForm'

describe('showcaseForm', () => {
  it('fills only the empty sections', () => {
    const out = fillEmpty({ agenda: 'Mine', phases: '  ' }, { agenda: 'Draft', phases: '- one', in_scope: '' })
    expect(out.sections).toEqual({ agenda: 'Mine', phases: '- one' })
    expect(out.filled).toBe(1)
  })

  it('sees unsaved text and error changes, but not blank error rows', () => {
    const saved = { sections: { agenda: 'A' }, errors: [] }
    expect(isDirty(saved, { agenda: 'A' }, [emptyError()])).toBe(false)
    expect(isDirty(saved, { agenda: 'B' }, [])).toBe(true)
    expect(isDirty(saved, { agenda: 'A' }, [{ problem: 'x', cause: '', fix: '' }])).toBe(true)
  })
})
