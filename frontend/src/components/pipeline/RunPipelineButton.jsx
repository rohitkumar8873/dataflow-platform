import { createElement, useState } from 'react'
import { Link } from 'react-router-dom'
import { Play } from 'lucide-react'
import { runBronzePipeline } from '../../services/bronzeService'

// One pipeline builds Bronze, Silver and Gold, so Silver and Gold reuse the Bronze run API.
// Incremental run only: full refresh stays on the Bronze page behind its confirm dialog.
function RunPipelineButton() {
  const [state, setState] = useState('idle') // 'idle' | 'starting' | 'started' | 'error'
  const [error, setError] = useState('')

  async function run() {
    setState('starting')
    setError('')
    try {
      await runBronzePipeline(false)
      setState('started')
    } catch (err) {
      setError(err?.message || 'Could not start the pipeline.')
      setState('error')
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={run}
        disabled={state === 'starting'}
        title="Runs the saved rules for Bronze, Silver and Gold"
        className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        <Play className="h-4 w-4" /> {state === 'starting' ? 'Starting…' : 'Run pipeline'}
      </button>
      {state === 'started' && (
        <span className="text-sm text-emerald-700">
          Pipeline started. Follow it in{' '}
          {createElement(Link, { to: '/monitoring', className: 'underline' }, 'Pipeline Monitoring')}.
        </span>
      )}
      {state === 'error' && <span className="text-sm text-red-600">{error}</span>}
    </div>
  )
}

export default RunPipelineButton
