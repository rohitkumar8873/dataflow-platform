// Formatting helpers for the Pipeline Monitoring page.
export const FINISHED_STATES = ['COMPLETED', 'FAILED', 'CANCELED']

// Status colours always sit next to the status text, so colour is never the only signal.
export const STATUS_STYLES = {
  COMPLETED: 'bg-green-50 text-green-700 ring-green-200',
  FAILED: 'bg-red-50 text-red-700 ring-red-200',
  CANCELED: 'bg-gray-100 text-gray-600 ring-gray-200',
  SKIPPED: 'bg-gray-100 text-gray-600 ring-gray-200',
  EXCLUDED: 'bg-gray-100 text-gray-600 ring-gray-200',
  STOPPED: 'bg-gray-100 text-gray-600 ring-gray-200',
}
export const RUNNING_STYLE = 'bg-blue-50 text-blue-700 ring-blue-200'

export const formatTime = (ms) =>
  ms ? new Date(ms).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'

export const formatDuration = (seconds) => {
  if (seconds === null || seconds === undefined) return '—'
  if (seconds < 60) return `${seconds.toFixed(1)}s`
  return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`
}

export const formatRows = (n) => (n === null || n === undefined ? '—' : n.toLocaleString('en-IN'))