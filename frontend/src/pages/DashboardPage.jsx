import { useEffect, useState } from 'react'
import ChartCard from '../components/dashboard/ChartCard'
import ChartEditor from '../components/dashboard/ChartEditor'
import SharePanel from '../components/dashboard/SharePanel'
import { getRole } from '../services/authToken'
import { Choice, Dropdown, TextField } from '../components/ui/FormControls'
import {
  deleteDashboard,
  getChartOptions,
  getGoldTables,
  listDashboards,
  saveDashboard,
} from '../services/dashboardService'
import { emptyChart, toSpec } from '../utils/chartSpec'

const field = 'w-full rounded border border-gray-300 px-3 py-2 text-sm'

export default function DashboardPage() {
  const [tables, setTables] = useState(null) // built Gold tables with columns (null = loading)
  const [options, setOptions] = useState(null)
  const [saved, setSaved] = useState([])
  const [name, setName] = useState('')
  const [charts, setCharts] = useState([])
  const [editing, setEditing] = useState(null) // null | 'new' | index of the chart being edited
  const [draft, setDraft] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [sharing, setSharing] = useState(false)

  // Once: Gold tables, chart options and saved dashboards (setState only in callbacks).
  // `active` ignores the answer of a run React already threw away (dev mode runs effects twice).
  useEffect(() => {
    let active = true
    Promise.all([getGoldTables(), getChartOptions(), listDashboards()])
      .then(([goldTables, chartOptions, dashboards]) => {
        if (!active) return
        setTables(goldTables)
        setOptions(chartOptions)
        setSaved(dashboards)
      })
      .catch((e) => {
        if (!active) return
        setTables([])
        setError(e.message)
      })
    return () => {
      active = false
    }
  }, [])

  const say = (message) => {
    setNotice(message)
    setError('')
  }

  const openDashboard = (dashboardName) => {
    const d = saved.find((s) => s.dashboard_name === dashboardName)
    setName(d?.dashboard_name || '')
    setCharts(d?.charts || [])
    setEditing(null)
    setSharing(false)
    say('')
  }

  const startNew = () => {
    setDraft(emptyChart(tables))
    setEditing('new')
  }

  const startEdit = (index) => {
    setDraft({ ...charts[index], dimension: charts[index].dimension || '' })
    setEditing(index)
  }

  const submitDraft = () => {
    const spec = toSpec(draft)
    setCharts(editing === 'new' ? [...charts, spec] : charts.map((c, i) => (i === editing ? spec : c)))
    setEditing(null)
    say(editing === 'new' ? 'Chart added. Save the dashboard to keep it.' : 'Chart updated. Save the dashboard to keep it.')
  }

  const removeChart = (index) => {
    setCharts(charts.filter((_, i) => i !== index))
    say('Chart removed. Save the dashboard to keep the change.')
  }

  const save = async () => {
    setBusy(true)
    try {
      const out = await saveDashboard(name.trim(), charts)
      setName(out.dashboard_name)
      setSaved(await listDashboards())
      say(`Saved dashboard "${out.dashboard_name}".`)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!window.confirm(`Delete dashboard "${name}"? The Gold tables are not affected.`)) return
    setBusy(true)
    try {
      await deleteDashboard(name)
      setSaved(await listDashboards())
      setName('')
      setCharts([])
      say('Dashboard deleted.')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (tables === null) return <p className="text-gray-500">Loading Gold tables…</p>

  const isSaved = saved.some((s) => s.dashboard_name === name)
  const canShare = isSaved && !['guest', 'user'].includes(getRole()) // links use the app's own workspace
  const button = 'rounded px-4 py-2 text-sm font-medium disabled:opacity-50'

  return (
    <div className="space-y-6">
      <p className="text-gray-600">
        Build charts from Gold tables and save them as a dashboard. Charts re-query Gold every time they load, so they
        always show the latest pipeline results.
      </p>

      {tables.length === 0 && !error && (
        <p className="rounded bg-yellow-50 p-3 text-sm text-yellow-800">
          No Gold tables yet. Save one on the Gold Layer page and run the pipeline first.
        </p>
      )}

      <section className="flex flex-wrap items-end gap-3 rounded-lg border bg-white p-4">
        <div className="w-56">
          <label className="block text-xs font-medium text-gray-600" htmlFor="dash-open">
            Open dashboard
          </label>
          <Dropdown id="dash-open" className={field} value={isSaved ? name : ''} onChange={(e) => openDashboard(e.target.value)}>
            <Choice value="">New dashboard…</Choice>
            {saved.map((d) => (
              <Choice key={d.dashboard_name} value={d.dashboard_name}>
                {d.dashboard_name}
              </Choice>
            ))}
          </Dropdown>
        </div>
        <div className="w-56">
          <label className="block text-xs font-medium text-gray-600" htmlFor="dash-name">
            Name
          </label>
          <TextField
            id="dash-name"
            className={field}
            placeholder="e.g. sales_overview"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <button
          type="button"
          className={`${button} bg-indigo-600 text-white hover:bg-indigo-700`}
          disabled={busy || !name.trim() || charts.length === 0 || editing !== null}
          onClick={save}
        >
          {busy ? 'Saving…' : 'Save dashboard'}
        </button>
        <button
          type="button"
          className={`${button} border text-gray-700 hover:bg-gray-50`}
          disabled={charts.length === 0}
          onClick={() => setRefreshKey((k) => k + 1)}
        >
          Refresh data
        </button>
        {canShare && (
          <button type="button" className={`${button} border border-indigo-300 text-indigo-700 hover:bg-indigo-50`} onClick={() => setSharing(!sharing)}>
            Share
          </button>
        )}
        {isSaved && (
          <button type="button" className={`${button} text-red-600 hover:bg-red-50`} disabled={busy} onClick={remove}>
            Delete
          </button>
        )}
      </section>

      {sharing && canShare && <SharePanel name={name} onClose={() => setSharing(false)} />}

      {error && <p className="whitespace-pre-wrap rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded bg-green-50 p-3 text-sm text-green-700">{notice}</p>}

      {editing !== null && draft && options ? (
        <ChartEditor
          draft={draft}
          tables={tables}
          options={options}
          onChange={setDraft}
          onSubmit={submitDraft}
          onCancel={() => setEditing(null)}
          submitLabel={editing === 'new' ? 'Add chart' : 'Update chart'}
        />
      ) : (
        tables.length > 0 &&
        charts.length < 12 && (
          <button
            type="button"
            className="rounded border border-dashed border-gray-400 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
            onClick={startNew}
          >
            + Add chart
          </button>
        )
      )}

      {charts.length === 0 && editing === null && tables.length > 0 && (
        <p className="text-sm text-gray-500">No charts yet. Open a saved dashboard or add a chart.</p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {charts.map((chart, i) => (
          <ChartCard
            key={i}
            chart={chart}
            refreshKey={refreshKey}
            onEdit={() => startEdit(i)}
            onRemove={() => removeChart(i)}
          />
        ))}
      </div>
    </div>
  )
}