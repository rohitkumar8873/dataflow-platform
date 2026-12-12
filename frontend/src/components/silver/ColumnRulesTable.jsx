// One row per Bronze column. Each control edits one field of that column's rule.
// Allowed values (cast types, case options, date formats) come from the backend via `options`.
import DateFormatPicker from './DateFormatPicker'

const DATE_CASTS = ['date', 'timestamp']
const field = 'w-full rounded border border-gray-300 px-2 py-1 text-sm disabled:bg-gray-100'

export default function ColumnRulesTable({ rules, options, onChange }) {
  const update = (index, key, value) =>
    onChange(
      rules.map((rule, i) => {
        if (i !== index) return rule
        const next = { ...rule, [key]: value }
        // Date formats only make sense for date/timestamp casts (the backend rejects them otherwise)
        if (key === 'cast' && !DATE_CASTS.includes(value)) next.dateFormatsText = ''
        return next
      }),
    )

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b text-left text-gray-500">
            <th className="py-2 pr-3">Column</th>
            <th className="py-2 pr-3">Trim</th>
            <th className="py-2 pr-3">Case</th>
            <th className="py-2 pr-3">Cast to</th>
            <th className="py-2 pr-3">Date formats</th>
            <th className="py-2 pr-3">Value map (FROM=TO per line)</th>
            <th className="py-2 pr-3">Fill nulls with</th>
            <th className="py-2 pr-3">Rename to</th>
            <th className="py-2 pr-3">Drop</th>
          </tr>
        </thead>
        <tbody>
          {rules.map((rule, i) => {
            const isDateCast = DATE_CASTS.includes(rule.cast)
            const locked = rule.name === '_ingested_at' // needed for deduplication
            return (
              <tr key={rule.name} className={`border-b align-top ${rule.drop ? 'opacity-40' : ''}`}>
                <td className="py-2 pr-3">
                  <div className="font-medium">{rule.name}</div>
                  <div className="text-xs text-gray-400">{rule.type}</div>
                </td>
                <td className="py-2 pr-3">
                  <input
                    type="checkbox"
                    checked={rule.trim}
                    onChange={(e) => update(i, 'trim', e.target.checked)}
                  />
                </td>
                <td className="py-2 pr-3">
                  <select className={`${field} min-w-24`} value={rule.case} onChange={(e) => update(i, 'case', e.target.value)}>
                    <option value="">—</option>
                    {options.case_options.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="py-2 pr-3">
                  <select className={`${field} min-w-36`} value={rule.cast} onChange={(e) => update(i, 'cast', e.target.value)}>
                    <option value="">keep</option>
                    {options.cast_types.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="py-2 pr-3">
                  {isDateCast ? (
                    <DateFormatPicker
                      value={rule.dateFormatsText}
                      examples={options.date_format_examples}
                      onChange={(text) => update(i, 'dateFormatsText', text)}
                    />
                  ) : (
                    <span className="text-xs text-gray-400">cast to date or timestamp first</span>
                  )}
                </td>
                <td className="py-2 pr-3">
                  <textarea
                    className={field}
                    rows={rule.valueMapText ? 2 : 1}
                    placeholder="FROM=TO"
                    value={rule.valueMapText}
                    onChange={(e) => update(i, 'valueMapText', e.target.value)}
                  />
                </td>
                <td className="py-2 pr-3">
                  <input
                    className={field}
                    value={rule.fillNull}
                    onChange={(e) => update(i, 'fillNull', e.target.value)}
                  />
                </td>
                <td className="py-2 pr-3">
                  <input
                    className={field}
                    disabled={locked}
                    value={rule.renameTo}
                    onChange={(e) => update(i, 'renameTo', e.target.value)}
                  />
                </td>
                <td className="py-2 pr-3">
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={rule.drop}
                    onChange={(e) => update(i, 'drop', e.target.checked)}
                  />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
