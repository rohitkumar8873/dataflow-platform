import { useRef, useState } from 'react'
import { CheckCircle2, Eye, FileUp, Loader2, RefreshCw, Upload, X, XCircle } from 'lucide-react'
import Card from '../components/ui/Card'
import PreviewTable from '../components/upload/PreviewTable'
import DataProfile from '../components/upload/DataProfile'
import UploadDeletePanel from '../components/upload/UploadDeletePanel'
import { useAsyncData } from '../hooks/useAsyncData'
import { validateIdentifier } from '../utils/identifiers'
import { fileExtension, fileKey, groupBySource, suggestSourceName } from '../utils/sourceNames'
import * as uploads from '../services/uploadService'
import { getRole } from '../services/authToken'

const primaryButtonClass =
  'inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50'
const buttonClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50'
const MAX_FILES = 20 // files in one list; each is checked and uploaded on its own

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

// ---------- Several files: one row each ----------
let nextId = 1

// Why this file's row can't be uploaded, or '' (the source name rule, and a different shape than its group)
function sourceProblem(item) {
  return item.sourceName ? validateIdentifier(item.sourceName) || '' : 'Source name is required.'
}

const columnList = (item) => (item.preview?.columns ?? []).map((c) => c.name.trim().toLowerCase()).sort().join(',')

// Files that share a source name land in one Bronze table, so their columns should match
function shapeWarnings(items) {
  const warnings = {}
  for (const group of groupBySource(items.filter((i) => i.preview))) {
    const [first, ...rest] = group.items
    for (const item of rest) {
      if (columnList(item) !== columnList(first)) {
        warnings[item.id] = `Its columns differ from ${first.file.name}, which uses the same source name.`
      }
    }
  }
  return warnings
}

const STATE_TEXT = {
  checking: 'Reading...',
  ready: 'Ready',
  invalid: "Can't be used",
  uploading: 'Uploading...',
  done: 'Uploaded',
  failed: 'Upload failed',
}

function StateIcon({ state }) {
  if (state === 'checking' || state === 'uploading') return <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
  if (state === 'done') return <CheckCircle2 className="h-4 w-4 text-emerald-600" />
  if (state === 'invalid' || state === 'failed') return <XCircle className="h-4 w-4 text-red-600" />
  return null
}

function FileRow({ item, selected, busy, warning, onSelect, onRename, onRemove }) {
  const nameError = item.state === 'invalid' ? '' : sourceProblem(item)
  const locked = busy || item.state === 'done' || item.state === 'uploading'
  return (
    <li className={`rounded-lg border px-3 py-2 ${selected ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200'}`}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-48 flex-1">
          <p className="break-all text-sm font-medium text-slate-800">{item.file.name}</p>
          <p className="text-xs text-slate-500">
            {formatBytes(item.file.size)}
            {item.preview ? ` · ${item.preview.columns.length} columns` : ''}
          </p>
        </div>
        <div className="w-64">
          <input
            aria-label={`Source name for ${item.file.name}`}
            value={item.sourceName}
            disabled={locked || item.state === 'invalid'}
            onChange={(event) => onRename(item.id, event.target.value.toLowerCase())}
            className="w-full rounded-lg border border-slate-300 px-2 py-1 font-mono text-sm outline-none focus:ring-2 focus:ring-indigo-200 disabled:bg-slate-50"
          />
        </div>
        <span className="flex w-32 items-center gap-1.5 text-xs text-slate-600">
          <StateIcon state={item.state} /> {STATE_TEXT[item.state]}
        </span>
        <div className="flex gap-1">
          {item.preview && (
            <button type="button" onClick={() => onSelect(item.id)} className={buttonClass} title="Show the preview and profile">
              <Eye className="h-4 w-4" /> Preview
            </button>
          )}
          {!locked && (
            <button type="button" onClick={() => onRemove(item.id)} aria-label={`Remove ${item.file.name}`}
              className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
      {item.error && <p className="mt-1 text-xs text-red-600">{item.error}</p>}
      {nameError && <p className="mt-1 text-xs text-red-600">{nameError}</p>}
      {!item.error && !nameError && warning && <p className="mt-1 text-xs text-amber-700">{warning}</p>}
      {item.result && (
        <p className="mt-1 break-all text-xs text-emerald-700">
          Stored at <span className="font-mono">{item.result.stored_path}</span>
        </p>
      )}
    </li>
  )
}

// ---------- Page ----------
function FileUploadPage() {
  const config = useAsyncData(uploads.getUploadConfig) // rules come from the backend, not hardcoded
  const fileInputRef = useRef(null)

  const [items, setItems] = useState([]) // one per chosen file
  const [selectedId, setSelectedId] = useState(null) // the file shown in Preview and Data profile
  const [profiles, setProfiles] = useState({}) // id -> { loading, data, error }
  const [notice, setNotice] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadCount, setUploadCount] = useState(0) // bumps to refresh "Recent uploads"

  const allowed = config.data?.allowed_extensions ?? []
  const maxMb = config.data?.max_mb ?? 0
  const selected = items.find((i) => i.id === selectedId) ?? null
  const profile = profiles[selectedId] ?? { loading: false, data: null, error: '' }
  const warnings = shapeWarnings(items)
  const toUpload = items.filter((i) => i.state === 'ready' || i.state === 'failed')
  const blocked = toUpload.some((i) => sourceProblem(i))
  const doneCount = items.filter((i) => i.state === 'done').length

  const update = (id, changes) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...changes } : i)))

  function loadProfile(item) {
    if (profiles[item.id]) return
    setProfiles((p) => ({ ...p, [item.id]: { loading: true, data: null, error: '' } }))
    uploads
      .profileFile(item.file)
      .then((data) => setProfiles((p) => ({ ...p, [item.id]: { loading: false, data, error: '' } })))
      .catch((err) => setProfiles((p) => ({ ...p, [item.id]: { loading: false, data: null, error: err.message } })))
  }

  function select(id) {
    setSelectedId(id)
    const item = items.find((i) => i.id === id)
    if (item?.preview) loadProfile(item) // the profile reads the whole file, so only for the file being looked at
  }

  // Quick checks in the browser (the backend checks again), then a preview of each file, one after another
  async function addFiles(fileList) {
    setNotice('')
    const known = new Set(items.map((i) => fileKey(i.file)))
    const chosen = Array.from(fileList ?? []).filter((f) => !known.has(fileKey(f)))
    const room = MAX_FILES - items.length
    if (chosen.length > room) setNotice(`Up to ${MAX_FILES} files at a time: ${chosen.length - room} were left out.`)
    const added = chosen.slice(0, Math.max(room, 0)).map((file) => {
      const ext = fileExtension(file.name)
      let error = ''
      if (!allowed.includes(ext)) error = `File type '.${ext}' is not allowed. Allowed: ${allowed.join(', ')}.`
      else if (file.size > maxMb * 1024 * 1024) error = `File is larger than the ${maxMb} MB limit.`
      return { id: nextId++, file, sourceName: suggestSourceName(file.name), state: error ? 'invalid' : 'checking',
        error, preview: null, result: null }
    })
    if (added.length === 0) return
    setItems((list) => [...list, ...added])

    let showFirst = selectedId === null // show the first readable file when nothing is shown yet
    for (const item of added.filter((i) => i.state === 'checking')) {
      try {
        const preview = await uploads.previewFile(item.file)
        update(item.id, { state: 'ready', preview })
        if (showFirst) {
          showFirst = false
          setSelectedId(item.id)
          loadProfile(item)
        }
      } catch (err) {
        update(item.id, { state: 'invalid', error: err.message })
      }
    }
  }

  function remove(id) {
    setItems((list) => list.filter((i) => i.id !== id))
    if (selectedId === id) setSelectedId(null)
  }

  function clearList() {
    setItems([])
    setSelectedId(null)
    setProfiles({})
    setNotice('')
  }

  // One file at a time, so each row shows its own result and one failure doesn't stop the rest
  async function handleUpload() {
    if (blocked || toUpload.length === 0) return
    setUploading(true)
    for (const item of toUpload) {
      update(item.id, { state: 'uploading', error: '' })
      try {
        const result = await uploads.uploadFile(item.file, item.sourceName)
        update(item.id, { state: 'done', result })
      } catch (err) {
        update(item.id, { state: 'failed', error: err.message })
      }
    }
    setUploading(false)
    setUploadCount((n) => n + 1)
  }

  function handleDrop(event) {
    event.preventDefault()
    addFiles(event.dataTransfer.files)
  }

  const sourceCount = groupBySource(toUpload).length

  return (
    <div className="space-y-6">
      <Card
        title="1. Choose files"
        action={items.length > 0 && !uploading && (
          <button type="button" onClick={clearList} className={buttonClass}>Clear list</button>
        )}
      >
        {/* Hidden native file picker; the drop zone below opens it */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          accept={allowed.map((ext) => `.${ext}`).join(',')}
          onChange={(event) => {
            addFiles(event.target.files)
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
            {items.length ? 'Drag more files here, or click to add more' : 'Drag one or more files here, or click to browse'}
          </p>
          <p className="text-xs text-slate-500">
            {config.loading
              ? 'Loading upload rules...'
              : config.error
                ? config.error
                : `Allowed: ${allowed.map((ext) => `.${ext}`).join(', ')} · max ${maxMb} MB per file · up to ${MAX_FILES} files`}
          </p>
        </div>
        {notice && <p className="mt-3 text-sm text-amber-700">{notice}</p>}

        {items.length > 0 && (
          <div className="mt-4 space-y-2">
            <p className="text-xs text-slate-500">
              Each file is saved under <span className="font-mono">raw_files/&lt;source name&gt;/yyyy/mm/dd/</span>.
              Files with the same source name (for example one file per day) go into the same Bronze table.
            </p>
            <ul className="space-y-2">
              {items.map((item) => (
                <FileRow key={item.id} item={item} selected={item.id === selectedId} busy={uploading}
                  warning={warnings[item.id]} onSelect={select} onRemove={remove}
                  onRename={(id, sourceName) => update(id, { sourceName })} />
              ))}
            </ul>
          </div>
        )}
      </Card>

      {selected?.preview && (
        <Card
          title={`2. Preview: ${selected.file.name}`}
          action={
            <span className="text-xs text-slate-500">
              {selected.preview.columns.length} columns · first {selected.preview.preview_row_count} rows
            </span>
          }
        >
          <PreviewTable columns={selected.preview.columns} rows={selected.preview.rows} />
        </Card>
      )}

      {selected?.preview && (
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

      {items.some((i) => i.preview) && (
        <Card title="3. Upload to the landing zone">
          <div className="space-y-3">
            <button
              onClick={handleUpload}
              disabled={blocked || uploading || toUpload.length === 0}
              className={primaryButtonClass}
            >
              <Upload className="h-4 w-4" />
              {uploading
                ? 'Uploading... (first upload can take up to a minute)'
                : toUpload.length === 0 && doneCount > 0
                  ? 'All files uploaded'
                  : toUpload.length > 1
                  ? `Upload ${toUpload.length} files (${sourceCount} ${sourceCount === 1 ? 'source' : 'sources'})`
                  : 'Upload file'}
            </button>
            {blocked && <p className="text-xs text-red-600">Fix the source names marked in red first.</p>}
            {doneCount > 0 && !uploading && (
              <div className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  {doneCount === 1 ? '1 file uploaded.' : `${doneCount} files uploaded.`} Register new sources on the
                  Bronze page; a source that is already registered picks the new files up on the next pipeline run.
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
