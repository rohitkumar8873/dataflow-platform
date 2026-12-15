// AI Pipeline Builder: the Build steps, in order. Each layer is checked against the real table of the layer
// before it, so the pipeline runs between saves (one pipeline builds Bronze, Silver and Gold).
export const BUILD_STEPS = [
  { id: 'land', label: 'Store the file and register it as a Bronze source' },
  { id: 'bronze', label: 'Run the pipeline to build the Bronze table' },
  { id: 'silver', label: 'Save the Silver rules and run the pipeline' },
  { id: 'gold', label: 'Save the Gold table and run the pipeline' },
  { id: 'dashboard', label: 'Save the dashboard' },
]

export const POLL_MS = 5000
export const MAX_WAIT_MS = 20 * 60 * 1000 // a run normally takes about a minute

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Start a pipeline run and wait until it ends. Throws when it fails, is cancelled or takes too long.
export async function runAndWait(api, { pollMs = POLL_MS, maxWaitMs = MAX_WAIT_MS, sleep = wait } = {}) {
  const run = await api.runPipeline()
  for (let waited = 0; waited < maxWaitMs; waited += pollMs) {
    await sleep(pollMs)
    const status = await api.getStatus(run.update_id)
    const update = status.update
    if (update && !update.is_active) {
      if (update.state === 'COMPLETED') return update
      const reason = status.errors?.[0] || 'open Pipeline Monitoring for details'
      throw new Error(`The pipeline run ended as ${update.state}: ${reason}`)
    }
  }
  throw new Error('The pipeline is still running after 20 minutes. Check Pipeline Monitoring, then retry.')
}

// Run the Build from step `startAt` (0 = from the beginning; a retry starts at the failed step).
// onStep(id, state, message) is called with state 'running', 'done' or 'failed'.
export async function runBuild({ file, plan, api, onStep, startAt = 0, waitOptions }) {
  const work = {
    land: () => api.land(file, plan.source_name),
    bronze: () => runAndWait(api, waitOptions),
    silver: async () => {
      await api.saveSilver(plan.source_name, plan.silver)
      await runAndWait(api, waitOptions)
    },
    gold: async () => {
      await api.saveGold(plan.gold_name, plan.gold)
      await runAndWait(api, waitOptions)
    },
    dashboard: () => api.saveDashboard(plan.gold_name, plan.charts),
  }
  for (const step of BUILD_STEPS.slice(startAt)) {
    onStep(step.id, 'running')
    try {
      await work[step.id]()
    } catch (error) {
      onStep(step.id, 'failed', error.message)
      throw error
    }
    onStep(step.id, 'done')
  }
}
