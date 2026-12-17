import { useEffect, useState } from 'react'
import { getProjectInfo } from '../services/projectService'

// The current catalog's project details. failed = could not be read (e.g. setup not run yet): don't block the app.
export function useProjectInfo() {
  const [info, setInfo] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    getProjectInfo()
      .then((data) => active && setInfo(data))
      .catch(() => active && setFailed(true))
    return () => {
      active = false
    }
  }, [])
  return { info, failed, setInfo }
}
