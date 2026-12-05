"use client"

// sales — loads the loop's files once the app is known, and again every minute and after each action; the names come from the CRM at render.
import { useCallback, useEffect, useMemo, useState } from "react"

import { useInMachine } from "../shell/content"
import { salesNames, salesState } from "./actions"
import { idsOf, nameMap } from "./pure"
import type { SalesState } from "./types"
import { useVisibleInterval } from "@/lib/use-visible-interval"

const REFRESH_MS = 60_000

export function useSales() {
  const inApp = useInMachine()
  const [state, setState] = useState<SalesState | null>(null)
  const [failed, setFailed] = useState(false)
  const [names, setNames] = useState<Record<string, string>>({})
  // Why the names are missing, said once above the list (rows then never show a record id).
  const [namesError, setNamesError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const s = await salesState()
    setState(s)
    setFailed(s === null)
  }, [])

  useEffect(() => {
    if (inApp) void reload()
  }, [inApp, reload])
  useVisibleInterval(() => void reload(), inApp ? REFRESH_MS : null)

  // One lookup per set of ids; the names are held in memory only, never written anywhere.
  const key = useMemo(() => (state ? idsOf(state).sort().join(",") : ""), [state])
  // A failed lookup is tried again on the next minute's reload, not only when the ids change.
  const retry = namesError ? state : null
  useEffect(() => {
    if (!key) return
    let live = true
    salesNames(key.split(","))
      .then((list) => {
        if (!live) return
        setNames(nameMap(list))
        setNamesError(null)
      })
      .catch((e: unknown) => live && setNamesError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [key, retry])

  return { inApp, state, failed, names, namesError, reload }
}
