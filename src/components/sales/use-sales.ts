"use client"

// sales — loads the loop's files once the app is known, and again every minute and after each action; the names come from the CRM at render.
import { useCallback, useEffect, useMemo, useState } from "react"

import { useInMachine } from "../shell/content"
import { salesNames, salesState } from "./actions"
import { idsOf, nameMap } from "./pure"
import type { SalesState } from "./types"

const REFRESH_MS = 60_000

export function useSales() {
  const inApp = useInMachine()
  const [state, setState] = useState<SalesState | null>(null)
  const [failed, setFailed] = useState(false)
  const [names, setNames] = useState<Record<string, string>>({})

  const reload = useCallback(async () => {
    const s = await salesState()
    setState(s)
    setFailed(s === null)
  }, [])

  useEffect(() => {
    if (!inApp) return
    void reload()
    const t = setInterval(() => void reload(), REFRESH_MS)
    return () => clearInterval(t)
  }, [inApp, reload])

  // One lookup per set of ids; the names are held in memory only, never written anywhere.
  const key = useMemo(() => (state ? idsOf(state).sort().join(",") : ""), [state])
  useEffect(() => {
    if (!key) return
    let live = true
    void salesNames(key.split(",")).then((list) => live && setNames(nameMap(list)))
    return () => {
      live = false
    }
  }, [key])

  return { inApp, state, failed, names, reload }
}
