import LineageGraph from '../lineage/LineageGraph'
import { LAYER_INFO } from '../../utils/lineageLayout'

const noop = () => {}

// The lineage graph as a picture for the showcase site: title, the graph, and what each colour means
export default function PipelineShot({ title, layout }) {
  return (
    <div className="bg-white p-6" style={{ width: layout.width + 48 }}>
      <p className="text-lg font-semibold text-slate-900">{title}</p>
      <div className="mt-1 mb-3 flex flex-wrap gap-4 text-xs text-slate-600">
        {layout.columns.map((c) => (
          <span key={c.layer} className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: LAYER_INFO[c.layer].color }} />
            {LAYER_INFO[c.layer].label}
          </span>
        ))}
      </div>
      <LineageGraph layout={layout} active={null} selectedId={null} searchHits={null} zoom={1} onHover={noop} onSelect={noop} />
    </div>
  )
}
