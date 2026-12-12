function ObjectCard({ icon: Icon, name, subtitle, badge, onClick }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      onClick={onClick}
      className={`w-full rounded-xl border border-slate-200 bg-white p-4 text-left transition ${
        onClick ? 'cursor-pointer hover:border-indigo-300 hover:shadow-sm' : ''
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-medium text-slate-800">{name}</p>
            {badge}
          </div>
          <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{subtitle || 'No description'}</p>
        </div>
      </div>
    </Tag>
  )
}

export default ObjectCard