"use client"

import { useState } from "react"

/** One async action behind a button: busy while it runs, then the failure's text or null. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async <R,>(f: () => Promise<R>): Promise<R | undefined> => {
    setBusy(true)
    setError(null)
    try {
      return await f()
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
      return undefined
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}
