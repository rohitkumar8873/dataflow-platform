import { useEffect, useState } from 'react'

// "running for 1m 12s" while a run is active (ticks once a second), else ''
export function useElapsed(startTime, active) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])
  if (!active || !startTime) return ''
  const seconds = Math.max(0, Math.floor((now - new Date(startTime).getTime()) / 1000))
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}
