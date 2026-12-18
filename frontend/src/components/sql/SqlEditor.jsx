import { useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react'
import { EditorView, basicSetup } from 'codemirror'
import { Compartment, EditorState, Prec } from '@codemirror/state'
import { keymap, placeholder } from '@codemirror/view'
import { SQLDialect, sql } from '@codemirror/lang-sql'
import { completeFromList } from '@codemirror/autocomplete'

// Databricks SQL: `backtick` names, -- and /* */ comments, case-insensitive names
const DatabricksSQL = SQLDialect.define({
  identifierQuotes: '`',
  caseInsensitiveIdentifiers: true,
  keywords:
    'select from where group by order having limit offset join inner left right full outer cross semi anti on using ' +
    'as with union all intersect except distinct case when then else end and or not in is null like ilike rlike between ' +
    'exists true false asc desc nulls first last over partition rows range preceding following unbounded current row ' +
    'qualify pivot unpivot lateral view explode values interval cast try_cast',
  types: 'string int integer bigint smallint tinyint double float decimal boolean date timestamp timestamp_ntz binary array map struct',
})

// lang-sql completes columns after "table." only; this also offers every column of the tables opened in the
// catalog browser on its own (SELECT re… -> region_code, revenue), like the Databricks editor does
function language(schema, defaultSchema) {
  const support = sql({ dialect: DatabricksSQL, upperCaseKeywords: true, schema, defaultSchema })
  const seen = new Map()
  for (const schemas of Object.values(schema || {})) {
    for (const tables of Object.values(schemas)) {
      for (const [table, columns] of Object.entries(tables)) {
        for (const column of columns) if (!seen.has(column)) seen.set(column, table)
      }
    }
  }
  const columns = [...seen].map(([label, table]) => ({ label, type: 'property', detail: table, boost: -1 }))
  return [support, support.language.data.of({ autocomplete: completeFromList(columns) })]
}

const theme = EditorView.theme({
  '&': { fontSize: '13px', border: '1px solid #e2e8f0', borderRadius: '0.5rem', backgroundColor: '#fff' },
  '&.cm-focused': { outline: '2px solid #c7d2fe' },
  '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', minHeight: '180px', maxHeight: '420px' },
  '.cm-gutters': { backgroundColor: '#f8fafc', borderRight: '1px solid #e2e8f0', color: '#94a3b8' },
})

/**
 * The SQL editing box (CodeMirror 6): highlighting, line numbers, bracket matching, autocomplete from `schema`
 * ({ catalog: { schema: { table: [columns] } } }), and Ctrl/Cmd+Enter to run.
 * ref gives insert(text) and runText() (the selection, or everything when nothing is selected).
 */
export default function SqlEditor({ value, onChange, onRun, schema, defaultSchema, ref }) {
  const host = useRef(null)
  const view = useRef(null)
  const languageSlot = useRef(new Compartment())
  const handlers = useRef({ onChange, onRun })
  useLayoutEffect(() => {
    handlers.current = { onChange, onRun }
  })

  const runText = () => {
    const state = view.current?.state
    if (!state) return value
    const { from, to } = state.selection.main
    return from === to ? state.doc.toString() : state.sliceDoc(from, to)
  }

  useImperativeHandle(ref, () => ({
    runText,
    insert(text) {
      const v = view.current
      if (!v) return
      const { from, to } = v.state.selection.main
      v.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } })
      v.focus()
    },
  }))

  useEffect(() => {
    const runKeys = Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => { handlers.current.onRun?.(runText()); return true } }]))
    view.current = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          runKeys,
          basicSetup,
          languageSlot.current.of(language(schema, defaultSchema)),
          placeholder('SELECT * FROM catalog.schema.table'),
          EditorView.lineWrapping,
          theme,
          EditorView.updateListener.of((u) => {
            if (u.docChanged) handlers.current.onChange?.(u.state.doc.toString())
          }),
          EditorView.contentAttributes.of({ 'aria-label': 'SQL editor' }),
        ],
      }),
    })
    return () => view.current?.destroy()
    // The editor is created once; value changes from outside (another tab) are applied below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const v = view.current
    if (v && value !== v.state.doc.toString()) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
    }
  }, [value])

  useEffect(() => {
    view.current?.dispatch({
      effects: languageSlot.current.reconfigure(language(schema, defaultSchema)),
    })
  }, [schema, defaultSchema])

  return <div ref={host} data-testid="sql-editor" />
}
