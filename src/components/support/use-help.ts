"use client"

// support — loads one of the read-only lists of the other subs (channels, guides, videos, gaps, reports) once the app is known,
// and again on `reload`. A failure is an error text; outside the app nothing loads.
import { useCallback, useEffect, useRef, useState } from "react"

import { useInMachine } from "../shell/content"

export function useHelp<R>(load: () => Promise<R>) {
  const inApp = useInMachine()
  const [value, setValue] = useState<R | null>(null)
  const [error, setError] = useState<string | null>(null)
  const loadRef = useRef(load)
  loadRef.current = load
  const reload = useCallback(async () => {
    try {
      setValue(await loadRef.current())
      setError(null)
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    }
  }, [])
  useEffect(() => {
    if (inApp) void reload()
  }, [inApp, reload])
  return { inApp, value, error, reload }
}
