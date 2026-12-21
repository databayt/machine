"use client"

// sales — one read behind a screen: loaded once the app is known, again on `reload`. The failure's text is kept, never thrown.
import { useCallback, useEffect, useState } from "react"

import { useInMachine } from "../shell/content"
import { errorText } from "./show"

export function useLoad<T>(read: () => Promise<T>, deps: readonly unknown[] = []) {
  const inApp = useInMachine()
  const [value, setValue] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (inApp !== true) return
    let live = true
    setLoaded(false)
    read()
      .then((v) => live && (setValue(v), setError(null)))
      .catch((e: unknown) => live && setError(errorText(e)))
      .finally(() => live && setLoaded(true))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inApp, tick, ...deps])
  const reload = useCallback(() => setTick((n) => n + 1), [])
  return { inApp, value, error, loaded, reload }
}
