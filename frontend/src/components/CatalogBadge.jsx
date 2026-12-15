import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Database } from 'lucide-react'
import apiClient from '../services/apiClient'

// Shows on every page which catalog DataFlow is working in. Click: Settings, where it can be changed.
function CatalogBadge() {
  const [info, setInfo] = useState(null)
  const navigate = useNavigate()

  useEffect(() => {
    let active = true
    apiClient
      .get('/api/setup/catalog')
      .then(({ data }) => active && setInfo(data))
      .catch(() => {}) // no badge if the backend can't say
    return () => {
      active = false
    }
  }, [])

  if (!info) return null
  return (
    <button type="button" onClick={() => navigate('/settings')} title="Change the catalog in Settings"
      className="flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100">
      <Database className="h-3.5 w-3.5" />
      Catalog: {info.catalog}
      {info.is_default && <span className="font-normal text-indigo-500">(default)</span>}
    </button>
  )
}

export default CatalogBadge
