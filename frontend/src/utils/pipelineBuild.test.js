import { describe, expect, it, vi } from 'vitest'
import { BUILD_STEPS, runAndWait, runBuild } from './pipelineBuild'

const plan = { source_name: 'sales', silver: { columns: [] }, gold_name: 'sales_by_city', gold: { base: 'sales' }, charts: [{ title: 'x' }] }
const noWait = { pollMs: 1, sleep: () => Promise.resolve() }

// A fake backend: every run is active once, then ends in `finalState`
function fakeApi(finalState = 'COMPLETED') {
  const calls = []
  let polls = 0
  return {
    calls,
    land: vi.fn(async () => calls.push('land')),
    runPipeline: vi.fn(async () => {
      calls.push('run')
      polls = 0
      return { update_id: 'u1' }
    }),
    getStatus: vi.fn(async () => {
      polls += 1
      const active = polls < 2
      return { update: { update_id: 'u1', is_active: active, state: active ? 'RUNNING' : finalState }, errors: ['boom'] }
    }),
    saveSilver: vi.fn(async () => calls.push('silver')),
    saveGold: vi.fn(async () => calls.push('gold')),
    saveDashboard: vi.fn(async () => calls.push('dashboard')),
  }
}

describe('runBuild', () => {
  it('lands, then runs the pipeline between every save, in order', async () => {
    const api = fakeApi()
    const events = []
    await runBuild({ file: 'f', plan, api, waitOptions: noWait, onStep: (id, state) => events.push(`${id}:${state}`) })
    expect(api.calls).toEqual(['land', 'run', 'silver', 'run', 'gold', 'run', 'dashboard'])
    expect(api.saveSilver).toHaveBeenCalledWith('sales', plan.silver)
    expect(api.saveGold).toHaveBeenCalledWith('sales_by_city', plan.gold)
    expect(api.saveDashboard).toHaveBeenCalledWith('sales_by_city', plan.charts)
    expect(events.filter((e) => e.endsWith(':done'))).toHaveLength(BUILD_STEPS.length)
  })

  it('stops at a failed run and reports the pipeline error', async () => {
    const api = fakeApi('FAILED')
    const events = []
    await expect(
      runBuild({ file: 'f', plan, api, waitOptions: noWait, onStep: (id, state, msg) => events.push([id, state, msg]) }),
    ).rejects.toThrow('ended as FAILED: boom')
    expect(events.at(-1)).toEqual(['bronze', 'failed', 'The pipeline run ended as FAILED: boom'])
    expect(api.saveSilver).not.toHaveBeenCalled()
  })

  it('a retry starts at the failed step and skips the steps already done', async () => {
    const api = fakeApi()
    await runBuild({ file: 'f', plan, api, waitOptions: noWait, onStep: () => {}, startAt: 3 })
    expect(api.calls).toEqual(['gold', 'run', 'dashboard'])
    expect(api.land).not.toHaveBeenCalled()
  })
})

describe('runAndWait', () => {
  it('gives up after the time limit', async () => {
    const api = { runPipeline: async () => ({ update_id: 'u' }), getStatus: async () => ({ update: { is_active: true } }) }
    await expect(runAndWait(api, { ...noWait, maxWaitMs: 3 })).rejects.toThrow('still running')
  })
})
