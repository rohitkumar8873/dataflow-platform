import { Construction } from 'lucide-react'

function PlaceholderPage({ title, description, phase }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-10 text-center max-w-2xl mx-auto">
      <Construction className="h-10 w-10 text-amber-500 mx-auto" />
      <h2 className="mt-4 text-2xl font-semibold text-slate-800">{title}</h2>
      <p className="mt-2 text-slate-600">{description}</p>
      <span className="inline-block mt-6 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
        Planned for Phase {phase}
      </span>
    </div>
  )
}

export default PlaceholderPage