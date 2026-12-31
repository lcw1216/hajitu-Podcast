import { useEffect } from 'react'

// Each cycle owns its request. Hiding the page cancels it, returning starts a fresh cycle.
export function usePoll(read: (signal: AbortSignal) => Promise<void>, delay: number | null) {
  useEffect(() => {
    if (delay === null) return
    let timer: number
    let active: AbortController | undefined
    let failures = 0
    async function poll() {
      const request = new AbortController()
      active = request
      const timeout = window.setTimeout(() => request.abort(), 15000)
      try {
        await read(request.signal)
        failures = 0
      } catch {
        failures++
      } finally {
        clearTimeout(timeout)
        if (active === request) {
          active = undefined
          timer = window.setTimeout(poll, failures ? Math.min(30000, 1000 * 2 ** failures) : delay!)
        }
      }
    }
    function stop() {
      clearTimeout(timer)
      active?.abort()
      active = undefined
    }
    function resume() {
      stop()
      if (!document.hidden) void poll()
    }
    resume()
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
    }
  }, [read, delay])
}
