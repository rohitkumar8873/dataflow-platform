import { useState } from 'react'
import DeleteConfigPanel from '../ui/DeleteConfigPanel'
import { Choice, Dropdown } from '../ui/FormControls'
import { deleteUpload, getUploadDeleteCheck } from '../../services/uploadService'

const when = (value) => (value ? new Date(value).toLocaleString() : '')

// Pick one uploaded file and delete it: the file in the landing volume and its row in the upload log.
// To delete every file of a source (and its Bronze setup), use the Data Sources page instead.
export default function UploadDeletePanel({ uploads, onDeleted }) {
  const [chosen, setChosen] = useState('')
  const [notice, setNotice] = useState('')
  const upload = uploads.find((u) => u.upload_id === chosen)

  return (
    <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
      <label className="block max-w-xl space-y-1 text-sm">
        <span className="font-medium text-slate-700">Delete one uploaded file</span>
        <Dropdown aria-label="File to delete" value={chosen} onChange={(e) => { setChosen(e.target.value); setNotice('') }}>
          <Choice value="">Choose a file…</Choice>
          {uploads.map((u) => (
            <Choice key={u.upload_id} value={u.upload_id}>
              {u.original_filename} · {u.source_name} · {when(u.uploaded_at)}
            </Choice>
          ))}
        </Dropdown>
      </label>
      {upload && (
        <DeleteConfigPanel
          key={upload.upload_id}
          name={upload.original_filename}
          buttonText="Delete this file…"
          title="Delete the uploaded file"
          load={() => getUploadDeleteCheck(upload.upload_id)}
          remove={(_, typed) => deleteUpload(upload.upload_id, typed)}
          describe={(c) => [
            <>The file <code>{c.stored_path}</code> in the landing volume, and its row in the upload log.</>,
            c.bronze_table
              ? <>Rows it already loaded into <code>{c.bronze_table}</code> stay until the pipeline runs with Full refresh.</>
              : <>Source <code>{c.source_name}</code> is not in Bronze yet, so no table is affected.</>,
            <>{c.other_files} other file(s) of <code>{c.source_name}</code> stay.</>,
          ]}
          onDeleted={(out) => {
            setChosen('')
            setNotice(`${out.original_filename} deleted. ${out.note}`)
            onDeleted?.(out)
          }}
        />
      )}
      {notice && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>}
    </div>
  )
}
