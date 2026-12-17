import { useState } from 'react'
import DeleteConfigPanel from '../ui/DeleteConfigPanel'
import { Choice, Dropdown } from '../ui/FormControls'
import { deleteBronzeSource, getBronzeDeleteCheck } from '../../services/bronzeService'

// Pick a registered source and remove it from Bronze. Only the Bronze setup goes: the pipeline drops the
// table on its next run, and the uploaded files stay so the source can be registered again.
export default function BronzeDeletePanel({ sources, onDeleted }) {
  const [chosen, setChosen] = useState('')
  const [notice, setNotice] = useState('')

  return (
    <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
      <label className="block max-w-xl space-y-1 text-sm">
        <span className="font-medium text-slate-700">Remove a source from Bronze</span>
        <Dropdown aria-label="Bronze source to remove" value={chosen} onChange={(e) => { setChosen(e.target.value); setNotice('') }}>
          <Choice value="">Choose a source…</Choice>
          {sources.map((s) => <Choice key={s} value={s}>{s}</Choice>)}
        </Dropdown>
      </label>
      {chosen && (
        <DeleteConfigPanel
          key={chosen}
          name={chosen}
          buttonText="Remove from Bronze…"
          title="Remove from Bronze"
          load={getBronzeDeleteCheck}
          remove={deleteBronzeSource}
          describe={(c) => [
            <>The Bronze setup for <code>{c.source_name}</code>.</>,
            <>The table <code>{c.bronze_table}</code>, the next time the pipeline runs.</>,
            <>The uploaded files stay, so you can register the source again later.</>,
          ]}
          onDeleted={(out) => {
            setChosen('')
            setNotice(`${out.source_name} removed from Bronze. ${out.note}`)
            onDeleted?.(out)
          }}
        />
      )}
      {notice && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>}
    </div>
  )
}
