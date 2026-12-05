import { useEffect, useRef } from "react"

/** setInterval that sleeps while the window is hidden: on becoming visible it runs `fn` once and resumes.
 *  `fn` is read through a ref (no need to memoize it); `ms = null` disables. `immediate` also runs `fn` on mount. */
export function useVisibleInterval(fn: () => void, ms: number | null, opts?: { immediate?: boolean }): void {
  const ref = useRef(fn)
  ref.current = fn
  const immediate = opts?.immediate ?? false

  useEffect(() => {
    if (ms === null) return
    let id: ReturnType<typeof setInterval> | null = null
    const stop = () => {
      if (id !== null) clearInterval(id)
      id = null
    }
    const start = () => {
      if (id === null) id = setInterval(() => ref.current(), ms)
    }
    const onVisibility = () => {
      if (document.hidden) {
        stop()
      } else {
        stop()
        ref.current()
        start()
      }
    }
    if (!document.hidden) {
      if (immediate) ref.current()
      start()
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      stop()
    }
  }, [ms, immediate])
}
