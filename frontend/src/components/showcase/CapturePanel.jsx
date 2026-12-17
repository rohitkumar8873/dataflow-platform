import { useState } from 'react'
import { Camera } from 'lucide-react'
import DashboardShot from './DashboardShot'
import PipelineShot from './PipelineShot'
import { getChartData, listDashboards } from '../../services/dashboardService'
import { getLineage } from '../../services/lineageService'
import { deleteImage, uploadImage } from '../../services/showcaseService'
import { captureElement, pngFile } from '../../utils/captureImage'
import { layoutGraph } from '../../utils/lineageLayout'

// One click: draw the pipeline (lineage) and every saved dashboard with live data, and add them as images.
// A capture replaces the earlier capture of the same thing, so the site always shows the current state.
export default function CapturePanel({ title, images, onChanged }) {
  const [progress, setProgress] = useState('')
  const [notice, setNotice] = useState('')
  const [problems, setProblems] = useState([])

  async function capture() {
    const added = []
    const failed = []
    setNotice('')
    setProblems([])
    try {
      setProgress('Drawing the pipeline…')
      try {
        const layout = layoutGraph(await getLineage())
        if (layout.nodes.length === 0) throw new Error('nothing to draw yet. Upload a source first.')
        const blob = await captureElement(<PipelineShot title={`${title}: data pipeline`} layout={layout} />,
          { width: layout.width + 48, wait: 300 })
        await uploadImage(pngFile(blob, 'pipeline'), 'pipeline', 'Data pipeline: sources to Bronze, Silver, Gold and dashboards', 'pipeline')
        added.push('the pipeline')
      } catch (e) {
        failed.push(`Pipeline: ${e.message}`)
      }

      const dashboards = (await listDashboards()).filter((d) => (d.charts || []).length > 0)
      for (const [n, d] of dashboards.entries()) {
        setProgress(`Drawing dashboard ${d.dashboard_name} (${n + 1} of ${dashboards.length})…`)
        try {
          const results = []
          for (const chart of d.charts) {
            // one at a time, like the Dashboards page, so the small warehouse isn't flooded
            results.push(await getChartData(chart).then((r) => ({ rows: r.rows }), (e) => ({ error: e.message })))
          }
          const blob = await captureElement(<DashboardShot name={d.dashboard_name} charts={d.charts} results={results} />)
          await uploadImage(pngFile(blob, d.dashboard_name), 'dashboard', `Dashboard: ${d.dashboard_name}`, `dashboard:${d.dashboard_name}`)
          added.push(`dashboard ${d.dashboard_name}`)
        } catch (e) {
          failed.push(`Dashboard ${d.dashboard_name}: ${e.message}`)
        }
      }

      // Captures of dashboards that were deleted since
      const current = new Set(dashboards.map((d) => `dashboard:${d.dashboard_name}`))
      for (const image of images.filter((i) => i.auto_key?.startsWith('dashboard:') && !current.has(i.auto_key))) {
        await deleteImage(image.id).catch((e) => failed.push(`Removing an old capture: ${e.message}`))
      }
    } catch (e) {
      failed.push(e.message)
    } finally {
      setProgress('')
      setProblems(failed)
      setNotice(added.length ? `Captured ${added.join(', ')}.` : '')
      onChanged()
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={capture} disabled={Boolean(progress)}
          className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
          <Camera className="h-4 w-4" aria-hidden="true" />
          {progress ? 'Capturing…' : 'Capture dashboards and pipeline'}
        </button>
        {progress && <span className="text-sm text-slate-600" role="status">{progress}</span>}
      </div>
      <p className="text-xs text-slate-600">
        Draws the pipeline (from Lineage) and every saved dashboard with its current data, and adds them under Pipeline
        and Dashboards. Capturing again replaces the earlier captures; images you uploaded yourself stay. Each chart
        runs one query on the SQL warehouse.
      </p>
      {notice && <p className="text-sm text-green-800">{notice}</p>}
      {problems.length > 0 && (
        <ul className="list-disc pl-5 text-sm text-red-700">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      )}
    </div>
  )
}
