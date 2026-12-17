// What one database pull did: rows landed, the Bronze table, and whether the pipeline started.
export default function PullResult({ result }) {
  if (result.skipped) {
    return (
      <p className="rounded border border-slate-200 bg-slate-50 p-2 text-xs text-slate-700">
        No new rows since the last pull{result.watermark ? ` (last value ${result.watermark})` : ''}. Nothing was landed.
      </p>
    )
  }
  return (
    <div className="space-y-1 rounded border border-green-200 bg-green-50 p-2 text-xs text-green-900">
      <p>
        Landed {result.rows.toLocaleString()} rows as Parquet in <code className="[overflow-wrap:anywhere]">{result.stored_path}</code>.
      </p>
      <p>
        Bronze table <code>{result.bronze_table}</code>{' '}
        {result.pipeline_update_id
          ? 'is refreshing now: the pipeline started, and Silver and Gold follow in the same run.'
          : 'fills on the next pipeline run.'}
      </p>
      {result.more && (
        <p className="text-amber-800">More rows are waiting: the next pull continues after {result.watermark}.</p>
      )}
      {result.pipeline_note && <p className="text-amber-800">{result.pipeline_note}</p>}
    </div>
  )
}
