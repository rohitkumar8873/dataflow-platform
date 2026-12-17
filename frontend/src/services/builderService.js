import apiClient from './apiClient'
import { runBronzePipeline } from './bronzeService'
import { saveSilverConfig } from './silverService'
import { saveGoldTable } from './goldService'
import { saveDashboard } from './dashboardService'

// The AI plan and the file upload can wait for the model and the SQL warehouse, so allow 3 minutes
const SLOW = { timeout: 180000 }
// Let the browser set multipart/form-data with the right boundary (never send FormData as JSON)
const MULTIPART = { 'Content-Type': 'multipart/form-data' }

// Preview + AI plan for one or more files: entries = [{ file, sourceName }]. Files that share a source name are
// one source. Nothing is stored.
export function planPipeline(entries, instruction = '') {
  const form = new FormData()
  entries.forEach(({ file, sourceName }) => {
    form.append('file', file)
    form.append('source_name', sourceName)
  })
  form.append('instruction', instruction)
  return apiClient.post('/api/builder/plan', form, { ...SLOW, headers: MULTIPART }).then((r) => r.data)
}

// Build step 1, once per source: store its files (Excel as CSV) and register the Bronze source
export function landFile(files, sourceName) {
  const form = new FormData()
  files.forEach((file) => form.append('file', file))
  form.append('source_name', sourceName)
  return apiClient.post('/api/builder/land', form, { ...SLOW, headers: MULTIPART }).then((r) => r.data)
}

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
