import { describe, expect, it } from 'vitest'
import * as gold from './goldRules'
import * as silver from './silverRules'

describe('custom SQL in configs', () => {
  it('silver keeps custom_sql and sends null when blank', () => {
    const form = silver.formFromConfig([], { custom_sql: 'SELECT * FROM source' })
    expect(form.customSql).toBe('SELECT * FROM source')
    expect(silver.configFromForm(form).custom_sql).toBe('SELECT * FROM source')
    expect(silver.configFromForm({ ...form, customSql: '   ' }).custom_sql).toBeNull()
  })

  it('gold keeps custom_sql and sends null when blank', () => {
    expect(gold.configFromForm({ ...gold.emptyForm(), base: 'products', customSql: ' SELECT 1 ' }).custom_sql).toBe('SELECT 1')
    expect(gold.formFromConfig('x', { base: 'p', custom_sql: 'SELECT 2' }).customSql).toBe('SELECT 2')
    expect(gold.configFromForm(gold.emptyForm()).custom_sql).toBeNull()
  })
})
