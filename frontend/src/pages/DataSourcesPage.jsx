import { useState } from 'react'
import { Database, RefreshCw } from 'lucide-react'
import Card from '../components/ui/Card'
import ObjectCard from '../components/catalog/ObjectCard'
import PreviewTable from '../components/upload/PreviewTable'
import { useAsyncData } from '../hooks/useAsyncData'
import * as sources from '../services/sourceService'
import ApiSourceCard from '../components/sources/ApiSourceCard'
import DeleteSourcePanel from '../components/sources/DeleteSourcePanel'
import SavedApiSources from '../components/sources/SavedApiSources'
import ApiHelpPanel from '../components/sources/ApiHelpPanel'
import DbSourceCard from '../components/sources/DbSourceCard'
import SavedDbSources from '../components/sources/SavedDbSources'
import { getRole } from '../services/authToken'

const buttonClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50'

const SCHEMA_COLUMNS = [
  { name: 'name', type: '' },
  { name: 'type', type: '' },
]
const FILE_COLUMNS = ['original_filename', 'file_type', 'size', 'uploaded_at', 'status', 'stored_path'].map(
  (name) => ({ name, type: '' }),
)

function formatBytes(bytes) {
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : '-'
}

// ---------- Detail for one source ----------
function SourceDetail({ source, onDeleted }) {
  const files = useAsyncData(() => sources.listSourceFiles(source.source_name), [source.source_name])
  const fileRows = (files.data ?? []).map((f) => ({
    ...f,
    size: formatBytes(f.size_bytes),
    uploaded_at: formatDate(f.uploaded_at),
  }))

  return (
    <div className="space-y-6">
      <Card title={`Columns in the latest "${source.source_name}" file`}>
        {source.columns.length === 0 ? (
          <p className="text-sm text-slate-500">No column information recorded.</p>
        ) : (
          <PreviewTable columns={SCHEMA_COLUMNS} rows={source.columns} />
        )}
      </Card>

      <Card title={`Files (${source.file_count})`}>
        {files.loading ? (
          <p className="text-sm text-slate-500">Loading...</p>
        ) : files.error ? (
          <p className="text-sm text-red-600">{files.error}</p>
        ) : (
          <PreviewTable columns={FILE_COLUMNS} rows={fileRows} />
        )}
      </Card>

      {getRole() !== 'guest' && <DeleteSourcePanel sourceName={source.source_name} onDeleted={onDeleted} />}
    </div>
  )
}

// ---------- Page ----------
function DataSourcesPage() {
  const { data, error, loading, reload } = useAsyncData(sources.listSources)
  const [selected, setSelected] = useState(null)
  const [deleted, setDeleted] = useState(null)
  const [savedVersion, setSavedVersion] = useState(0)
  const [dbVersion, setDbVersion] = useState(0)
  const selectedSource = data?.find((s) => s.source_name === selected)
  const onDeleted = (result) => {
    setDeleted(result)
    setSelected(null)
    reload()
  }

  return (
    <div className="space-y-6">
      <ApiHelpPanel />
      <ApiSourceCard onLanded={reload} onSaved={() => setSavedVersion((v) => v + 1)} />
      <SavedApiSources version={savedVersion} canEdit={getRole() !== 'guest'} onRefreshed={reload} />
      {getRole() !== 'guest' && <DbSourceCard onSaved={() => { setDbVersion((v) => v + 1); reload() }} />}
      <SavedDbSources version={dbVersion} canEdit={getRole() !== 'guest'} onRefreshed={reload} />
      <Card
        title="Data sources"
        action={
          <button onClick={reload} className={buttonClass}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        }
      >
        {loading ? (
          <p className="text-sm text-slate-500">Loading... (the SQL warehouse may take up to a minute to start)</p>
        ) : error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : data.length === 0 ? (
          <p className="text-sm text-slate-500">No sources yet. Upload a file on the File Upload page to create one.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.map((s) => (
              <ObjectCard
                key={s.source_name}
                icon={Database}
                name={s.source_name}
                subtitle={`${s.file_count} file(s) · ${formatBytes(s.total_bytes)} · last upload ${formatDate(s.last_uploaded_at)}`}
                badge={
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-500">
                    {s.latest_file_type}
                  </span>
                }
                onClick={() => setSelected(s.source_name)}
              />
            ))}
          </div>
        )}
      </Card>

      {deleted && (
        <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          Deleted {deleted.source_name}: {deleted.deleted_files} file(s) and its records. {deleted.note}
        </p>
      )}
      {selectedSource && <SourceDetail key={selectedSource.source_name} source={selectedSource} onDeleted={onDeleted} />}
    </div>
  )
}

export default DataSourcesPage