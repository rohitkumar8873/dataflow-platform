import apiClient from './apiClient'
import { runBronzePipeline } from './bronzeService'
import { saveSilverConfig } from './silverService'
import { saveGoldTable } from './goldService'
import { saveDashboard } from './dashboardService'

// The AI plan and the file upload can wait for the model and the SQL warehouse, so allow 3 minutes
const SLOW = { timeout: 180000 }
// Let the browser set multipart/form-data with the right boundary (never send FormData as JSON)
const MULTIPART = { 'Content-Type': 'multipart/form-data' }

function fileForm(file, sourceName, extra = {}) {
  const form = new FormData()
  form.append('file', file)
  form.append('source_name', sourceName)
  Object.entries(extra).forEach(([key, value]) => form.append(key, value))
  return form
}

// Preview + AI plan. Nothing is stored.
export const planPipeline = (file, sourceName, instruction = '') =>
  apiClient
    .post('/api/builder/plan', fileForm(file, sourceName, { instruction }), { ...SLOW, headers: MULTIPART })
    .then((r) => r.data)

// Build step 1: store the file (Excel as CSV) and register the Bronze source
export const landFile = (file, sourceName) =>
  apiClient.post('/api/builder/land', fileForm(file, sourceName), { ...SLOW, headers: MULTIPART }).then((r) => r.data)

export const getRunStatus = (updateId) =>
  apiClient.get('/api/bronze/pipeline/status', { ...SLOW, params: { update_id: updateId } }).then((r) => r.data)

// Everything the Build button needs, in one object (tests pass a fake one)
export const builderApi = {
  land: landFile,
  runPipeline: () => runBronzePipeline(false),
  getStatus: getRunStatus,
  saveSilver: saveSilverConfig,
  saveGold: saveGoldTable,
  saveDashboard,
}
