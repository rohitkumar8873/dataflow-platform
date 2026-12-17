import { useRef, useState } from 'react'
import { CheckCircle2, FileUp, RefreshCw, Upload } from 'lucide-react'
import Card from '../components/ui/Card'
import PreviewTable from '../components/upload/PreviewTable'
import DataProfile from '../components/upload/DataProfile'
import UploadDeletePanel from '../components/upload/UploadDeletePanel'
import { useAsyncData } from '../hooks/useAsyncData'
import { validateIdentifier } from '../utils/identifiers'
import * as uploads from '../services/uploadService'
import { getRole } from '../services/authToken'

const primaryButtonClass =
  'inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50'
const buttonClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50'

// "Sales Report 2024.csv" -> "sales_report_2024"
function suggestSourceName(filename) {
  let name = filename
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (/^[0-9]/.test(name)) name = `src_${name}`
  return name.slice(0, 100)
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

// ---------- Recent uploads (from dataflow.metadata.file_uploads) ----------
function RecentUploads({ refreshKey }) {
  const { data, error, loading, reload } = useAsyncData(() => uploads.listUploads(20), [refreshKey])

  // The API returns { columns: [...names], rows: [[...values]] }; turn rows into objects
  const columns = (data?.columns ?? []).map((name) => ({ name, type: '' }))
  const rows = (data?.rows ?? []).map((row) => Object.fromEntries(row.map((value, i) => [data.columns[i], value])))

  return (
    <Card
      title="Recent uploads"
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
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-500">No uploads yet.</p>
      ) : (
        <>
          <PreviewTable columns={columns} rows={rows} />
          {getRole() !== 'guest' && <UploadDeletePanel uploads={rows} onDeleted={reload} />}
        </>
      )}
    </Card>
  )
}

// ---------- Page ----------
function FileUploadPage() {
  const config = useAsyncData(uploads.getUploadConfig) // rules come from the backend, not hardcoded
  const fileInputRef = useRef(null)

  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [sourceName, setSourceName] = useState('')
  const [status, setStatus] = useState('idle') // idle | previewing | ready | uploading | done
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const [uploadCount, setUploadCount] = useState(0) // bumps to refresh "Recent uploads"
  const [profile, setProfile] = useState({ loading: false, data: null, error: '' })

  const allowed = config.data?.allowed_extensions ?? []
  const maxMb = config.data?.max_mb ?? 0
  const sourceError = sourceName ? validateIdentifier(sourceName) : 'Source name is required.'

  async function handleFile(selected) {
    if (!selected) return
    setError(null)
    setResult(null)
    setPreview(null)
    setProfile({ loading: false, data: null, error: '' })

    // Quick checks in the browser (the backend checks again)
    const ext = selected.name.includes('.') ? selected.name.split('.').pop().toLowerCase() : ''
    if (!allowed.includes(ext)) {
      setFile(null)
      setStatus('idle')
      setError(`File type '.${ext}' is not allowed. Allowed: ${allowed.join(', ')}.`)
      return
    }
    if (selected.size > maxMb * 1024 * 1024) {
      setFile(null)
      setStatus('idle')
      setError(`File is larger than the ${maxMb} MB limit.`)
      return
    }

    setFile(selected)
    setSourceName(suggestSourceName(selected.name))
    setStatus('previewing')
    try {
      setPreview(await uploads.previewFile(selected))
      setStatus('ready')
      // The profile reads the whole file, so it comes after the quick preview and never blocks the upload
      setProfile({ loading: true, data: null, error: '' })
      uploads
        .profileFile(selected)
        .then((data) => setProfile({ loading: false, data, error: '' }))
        .catch((err) => setProfile({ loading: false, data: null, error: err.message }))
    } catch (err) {
      setError(err.message)
      setStatus('idle')
    }
  }

  async function handleUpload() {
    if (!file || sourceError) return
    setStatus('uploading')
    setError(null)
    try {
      setResult(await uploads.uploadFile(file, sourceName))
      setStatus('done')
      setUploadCount((n) => n + 1)
    } catch (err) {
      setError(err.message)
      setStatus('ready')
    }
  }

  function handleDrop(event) {
    event.preventDefault()
    handleFile(event.dataTransfer.files[0])
  }

  return (
    <div className="space-y-6">
      <Card title="1. Choose a file">
        {/* Hidden native file picker; the drop zone below opens it */}
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept={allowed.map((ext) => `.${ext}`).join(',')}
          onChange={(event) => {
            handleFile(event.target.files[0])
            event.target.value = '' // allows choosing the same file again
          }}
        />
        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(event) => event.key === 'Enter' && fileInputRef.current?.click()}
          onDragOver={(event) => event.preventDefault()}
          onDrop={handleDrop}
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-10 text-center hover:border-indigo-400 hover:bg-indigo-50/40"
        >
          <FileUp className="h-8 w-8 text-indigo-500" />
          <p className="text-sm font-medium text-slate-700">
            {file ? `${file.name} (${formatBytes(file.size)})` : 'Drag a file here, or click to browse'}
          </p>
          <p className="text-xs text-slate-500">
            {config.loading
              ? 'Loading upload rules...'
              : config.error
                ? config.error
                : `Allowed: ${allowed.map((ext) => `.${ext}`).join(', ')} · max ${maxMb} MB`}
          </p>
        </div>
        {status === 'previewing' && <p className="mt-3 text-sm text-slate-500">Reading file...</p>}
        {error && <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      </Card>

      {preview && (
        <Card
          title="2. Preview"
          action={
            <span className="text-xs text-slate-500">
              {preview.columns.length} columns · first {preview.preview_row_count} rows
            </span>
          }
        >
          <PreviewTable columns={preview.columns} rows={preview.rows} />
        </Card>
      )}

      {preview && (
        <Card
          title="Data profile"
          action={<span className="text-xs text-slate-500">whole file · nothing is stored</span>}
        >
          {profile.loading && <p className="text-sm text-slate-500">Profiling every column...</p>}
          {profile.error && <p className="text-sm text-red-600">{profile.error}</p>}
          {profile.data && (
            <DataProfile
              profile={profile.data}
              footer="After uploading and registering this source on Bronze, open Silver and click 'Use file profile' to load these rules into the form."
            />
          )}
        </Card>
      )}

      {preview && (
        <Card title="3. Upload to the landing zone">
          <div className="max-w-md space-y-3">
            <div>
              <label htmlFor="source-name" className="block text-sm font-medium text-slate-700">
                Source name
              </label>
              <input
                id="source-name"
                value={sourceName}
                disabled={status === 'uploading' || status === 'done'}
                onChange={(event) => setSourceName(event.target.value.toLowerCase())}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-200 disabled:bg-slate-50"
              />
              {sourceError ? (
                <p className="mt-1 text-xs text-red-600">{sourceError}</p>
              ) : (
                <p className="mt-1 text-xs text-slate-500">
                  Saved under <span className="font-mono">raw_files/{sourceName}/yyyy/mm/dd/</span>
                </p>
              )}
            </div>

            <button
              onClick={handleUpload}
              disabled={Boolean(sourceError) || status === 'uploading' || status === 'done'}
              className={primaryButtonClass}
            >
              <Upload className="h-4 w-4" />
              {status === 'uploading' ? 'Uploading... (first upload can take up to a minute)' : 'Upload file'}
            </button>

            {result && (
              <div className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  Uploaded. Stored at <span className="break-all font-mono">{result.stored_path}</span>
                </div>
              </div>
            )}
          </div>
        </Card>
      )}

      <RecentUploads refreshKey={uploadCount} />
    </div>
  )
}

export default FileUploadPage
