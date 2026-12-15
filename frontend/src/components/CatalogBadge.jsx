import { useEffect, useState } from 'react'
import { Database } from 'lucide-react'
import apiClient from '../services/apiClient'
import { setCatalog } from '../services/catalogChoice'
import { fetchCatalogNames } from '../services/catalogList'

// On every page: which catalog DataFlow works in, and a dropdown to switch it right here.
// Switching reloads the app, so every page loads its data from the chosen catalog.
function CatalogBadge() {
  const [info, setInfo] = useState(null) // { catalog, default, is_default }
  const [names, setNames] = useState(null) // null = can't list (guests): plain badge, no dropdown

  useEffect(() => {
    let active = true
    apiClient
      .get('/api/setup/catalog')
      .then(({ data }) => active && setInfo(data))
      .catch(() => {})
    fetchCatalogNames()
      .then((list) => active && setNames(list))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  function refreshNames() {
    fetchCatalogNames().then(setNames).catch(() => {})
  }

  function choose(event) {
    const name = event.target.value
    setCatalog(name === info.default ? '' : name) // the default needs no header
    window.location.reload()
  }

  if (!info) return null
  const pill = 'flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs text-indigo-700'

  if (!names) {
    return (
      <span className={`${pill} font-medium`}>
        <Database className="h-3.5 w-3.5" />
        Catalog: {info.catalog}
        {info.is_default && <span className="font-normal text-indigo-500">(default)</span>}
      </span>
    )
  }

  const options = names.includes(info.catalog) ? names : [info.catalog, ...names]
  return (
    <label className={pill} title="Every page works in this catalog">
      <Database className="h-3.5 w-3.5" />
      Catalog:
      <select value={info.catalog} onChange={choose} onFocus={refreshNames}
        className="cursor-pointer bg-transparent font-medium focus:outline-none">
        {options.map((name) => (
          <option key={name} value={name}>
            {name === info.default ? `${name} (default)` : name}
          </option>
        ))}
      </select>
    </label>
  )
}

export default CatalogBadge
