"use client"

// The target rows (Kun, the agents installed here, the chat seats), loaded once. Null until both reads settle,
// so a caller that needs them (a mention by name) can skip instead of waiting.
import { useEffect, useMemo, useState } from "react"

import { drivers } from "../driver/actions"
import { webSeats } from "../brainstorm/actions"
import { readyTargetRows } from "./ready-pure"
import type { TargetRow } from "./target-pure"
import { useReady } from "./use-ready"

export function useTargetRows(enabled: boolean, kunName = "Kun"): TargetRow[] | null {
  const [read, setRead] = useState<{ installed: ReadonlySet<string> | null; seats: { id: string; name: string }[] } | null>(null)
  // Only ready targets are listed; Kun alone until the first answer.
  const ready = useReady()
  useEffect(() => {
    if (!enabled) return
    let live = true
    Promise.all([
      drivers().then((d) => new Set(d.filter((x) => x.installed).map((x) => x.kind)) as ReadonlySet<string>).catch(() => null),
      webSeats().then((l) => l.seats.map((s) => ({ id: s.id, name: s.name }))).catch(() => []),
    ]).then(([installed, seats]) => live && setRead({ installed, seats }))
    return () => {
      live = false
    }
  }, [enabled])
  return useMemo<TargetRow[] | null>(() => (read ? readyTargetRows(read.installed, read.seats, kunName, ready) : null), [read, kunName, ready])
}
