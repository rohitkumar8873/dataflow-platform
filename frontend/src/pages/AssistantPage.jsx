import { useEffect, useState } from 'react'
import AnswerCard from '../components/ai/AnswerCard'
import { TextField } from '../components/ui/FormControls'
import { askQuestion, getAiInfo } from '../services/aiService'

const EXAMPLES = ['Top 3 cities by revenue', 'How many orders per category?', 'Which customers signed up most recently?']

export default function AssistantPage() {
  const [info, setInfo] = useState(null)
  const [infoError, setInfoError] = useState('')
  const [question, setQuestion] = useState('')
  const [scope, setScope] = useState('') // '' = all tables, else catalog.schema.table
  const [history, setHistory] = useState([]) // newest first: { id, question, loading, answer, error }
  const busy = history.some((h) => h.loading)

  // Once: model name, limits and the tables the assistant can see
  useEffect(() => {
    let active = true
    getAiInfo()
      .then((data) => active && setInfo(data))
      .catch((e) => active && setInfoError(e.message))
    return () => {
      active = false
    }
  }, [])

  const updateItem = (id, changes) => setHistory((items) => items.map((h) => (h.id === id ? { ...h, ...changes } : h)))

  const ask = async (text) => {
    const q = text.trim()
    if (q.length < 3 || busy) return
    const id = Date.now()
    setHistory((items) => [{ id, question: q, loading: true }, ...items])
    setQuestion('')
    try {
      updateItem(id, { loading: false, answer: await askQuestion(q, scope) })
    } catch (e) {
      updateItem(id, { loading: false, error: e.message })
    }
  }

  return (
    <div className="space-y-6">
      <p className="text-gray-600">
        Ask a question about your data in plain English. The assistant writes SQL, the backend checks it (read-only,
        Silver and Gold tables only, row-limited, time-limited), then runs it. The SQL is always shown so you can
        check the answer.
      </p>

      <section className="space-y-3 rounded-lg border bg-white p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor="ai-scope" className="font-medium text-gray-700">
            Ask about
          </label>
          <select
            id="ai-scope"
            className="rounded border border-gray-300 px-2 py-1 text-sm"
            value={scope}
            disabled={busy}
            onChange={(e) => setScope(e.target.value)}
          >
            <option value="">All Silver and Gold tables</option>
            {(info?.tables || []).map((line) => {
              const name = line.split('(')[0].trim()
              return (
                <option key={name} value={name}>
                  {name}
                </option>
              )
            })}
          </select>
          {scope && <span className="text-xs text-gray-500">The AI sees and reads only this table.</span>}
        </div>
        <div className="flex gap-2">
          <TextField
            className="flex-1 rounded border border-gray-300 px-3 py-2 text-sm"
            placeholder="e.g. Which city has the highest revenue?"
            maxLength={500}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && ask(question)}
          />
          <button
            type="button"
            className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            disabled={busy || question.trim().length < 3}
            onClick={() => ask(question)}
          >
            {busy ? 'Asking…' : 'Ask'}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              className="rounded-full border border-gray-300 px-3 py-1 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              disabled={busy}
              onClick={() => ask(example)}
            >
              {example}
            </button>
          ))}
        </div>
        {info && (
          <details className="text-xs text-gray-500">
            <summary className="cursor-pointer">
              Model: {info.model} · max {info.max_rows} rows · {info.timeout_seconds}s limit · {info.tables.length} tables
            </summary>
            <ul className="mt-2 space-y-1 font-mono">
              {info.tables.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </details>
        )}
        {infoError && <p className="text-xs text-red-600">{infoError}</p>}
      </section>

      <div className="space-y-4">
        {history.map((item) => (
          <AnswerCard key={item.id} item={item} />
        ))}
      </div>
    </div>
  )
}