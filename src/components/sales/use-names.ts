"use client"

// sales — the names of the schools a screen lists, asked of the CRM once per set of ids and held in memory only. A name that is not here yet is a dash on screen.
import { useEffect, useState } from "react"

import { salesNames } from "./actions"
import { nameMap } from "./show"

export function useNames(ids: string[]): { names: Record<string, string>; error: string | null } {
  const [names, setNames] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const key = ids.join(",")
  useEffect(() => {
    if (!key) return
    let live = true
    salesNames(key.split(","))
      .then((list) => live && (setNames(nameMap(list)), setError(null)))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [key])
  return { names, error }
}
