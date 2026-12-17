import { createElement as h } from 'react'

// What a notebook run is doing, or what it landed.
export default function NotebookResult({ run }) {
  if (!run.done) {
    return (
      <p className="text-sm text-gray-700">
        The notebook is running in Databricks ({run.state.toLowerCase().replaceAll('_', ' ')}). Serverless start-up can take a minute…{' '}
        {run.run_page_url && h('a', { href: run.run_page_url, target: '_blank', rel: 'noreferrer', className: 'text-indigo-600 underline' }, 'Open the run')}
      </p>
    )
  }
  if (!run.ok) {
    return (
      <p className="text-sm text-red-600">
        The notebook run failed: {run.error || run.result}{' '}
        {run.run_page_url && h('a', { href: run.run_page_url, target: '_blank', rel: 'noreferrer', className: 'underline' }, 'See the run')}
      </p>
    )
  }
  const out = run.output || {}
  if (out.skipped) {
    return (
      <p className="text-sm text-slate-700">
        No new rows since the last run (watermark {out.watermark}), so nothing landed and the pipeline was not started.{' '}
        {run.run_page_url && h('a', { href: run.run_page_url, target: '_blank', rel: 'noreferrer', className: 'text-indigo-600 underline' }, 'Open the run')}
      </p>
    )
  }
  return (
    <div className="space-y-1 text-sm text-green-700">
      <p>
        Landed {out.rows} rows (plan from {out.plan_from}) and registered <code>{out.bronze_table}</code> for Bronze.
        {out.watermark && <> New watermark: <code>{out.watermark}</code>.</>}
      </p>
      <p>
        {out.pipeline_update_id
          ? 'The pipeline is now building the Bronze, Silver and Gold tables. Follow it on Pipeline Monitoring.'
          : 'Run the pipeline from the Bronze page to create the table.'}{' '}
        {run.run_page_url && h('a', { href: run.run_page_url, target: '_blank', rel: 'noreferrer', className: 'text-indigo-600 underline' }, 'Open the notebook run')}
      </p>
    </div>
  )
}
