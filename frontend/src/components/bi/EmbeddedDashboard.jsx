import { useEffect, useRef, useState } from 'react'
import { DatabricksDashboard } from '@databricks/aibi-client'
import { getEmbed } from '../../services/biService'
import { viewerOptions } from '../../utils/biEmbed'

// One published Databricks AI/BI dashboard, drawn live by the official client.
// The backend hands out a one-hour token for this dashboard only; getNewToken keeps a long session going.
export default function EmbeddedDashboard({ id, height = 640 }) {
  const box = useRef(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    let viewer = null
    getEmbed(id)
      .then((embed) => {
        if (!active || !box.current) return
        const refresh = async () => (await getEmbed(id)).token
        viewer = new DatabricksDashboard(viewerOptions(embed, box.current, refresh))
        viewer.initialize()
        setLoading(false)
      })
      .catch((e) => {
        if (!active) return
        setError(e.message)
        setLoading(false)
      })
    return () => {
      active = false
      try {
        viewer?.destroy?.()
      } catch {
        // already gone
      }
    }
  }, [id])

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white" style={{ height }}>
      {loading && <p className="p-4 text-sm text-slate-500">Loading the live dashboard…</p>}
      {error && <p className="whitespace-pre-wrap p-4 text-sm text-red-700">{error}</p>}
      <div ref={box} data-testid={`bi-${id}`} className="h-full w-full" />
    </div>
  )
}
