const styles = {
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  failed: 'bg-red-50 text-red-700 ring-red-600/20',
  running: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  planned: 'bg-slate-100 text-slate-600 ring-slate-500/20',
}

function StatusBadge({ status, label }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
        styles[status] ?? styles.planned
      }`}
    >
      {label ?? status}
    </span>
  )
}

export default StatusBadge