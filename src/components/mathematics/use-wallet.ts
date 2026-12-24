"use client"

// mathematics/use-wallet — what the live widgets read, held by the screen so a page change keeps it: the points, who you
// are, and this year's activity (the score needs it even if the grid was never opened; the grid's own reading wins).
import { useCallback, useEffect, useMemo, useState } from "react"

import { pointsSummary } from "../points/actions"
import { parseSummary, type Summary } from "../points/pure"
import { getProfile } from "../profile/actions"
import { contributions } from "./actions"
import type { Contributions } from "./types"

export function useWallet(inApp: boolean | null) {
  const [raw, setRaw] = useState<unknown>(undefined)
  const [login, setLogin] = useState<string | null>(null)
  const [activity, setActivity] = useState<Contributions | null>(null)
  // A year that could not be read leaves the last good one in the score.
  const onData = useCallback((c: Contributions | null) => {
    if (c) setActivity(c)
  }, [])

  useEffect(() => {
    if (!inApp) return
    let live = true
    pointsSummary().then((r) => live && setRaw(r))
    getProfile()
      .then((p) => live && setLogin(p?.login ?? null))
      .catch(() => {})
    void contributions(new Date().getFullYear()).then((r) => {
      if (live && r.ok) setActivity((seen) => seen ?? r.data)
    })
    return () => {
      live = false
    }
  }, [inApp])

  const summary: Summary | null | undefined = useMemo(() => (raw === undefined ? undefined : parseSummary(raw)), [raw])
  return { raw, summary, login, activity, onData }
}
