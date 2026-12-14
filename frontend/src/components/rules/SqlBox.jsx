import { createElement } from 'react'

// Multi-line SQL box. The backend checks the SQL (one SELECT only, allowed tables only) before using it.
function SqlBox({ value, onChange, placeholder }) {
  return createElement('textarea', {
    value,
    onChange,
    placeholder,
    rows: 5,
    spellCheck: false,
    className:
      'w-full rounded border border-gray-300 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none',
  })
}

export default SqlBox
