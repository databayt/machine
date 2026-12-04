"use client"

// The target rows (Kun, the agents installed here, the chat seats), loaded once. Null until both reads settle,
// so a caller that needs them (a mention by name) can skip instead of waiting.
import { useEffect, useState } from "react"

import { drivers } from "../driver/actions"
import { webSeats } from "../web/actions"
import { targetRows, type TargetRow } from "./target-pure"

export function useTargetRows(enabled: boolean, kunName = "Kun"): TargetRow[] | null {
  const [rows, setRows] = useState<TargetRow[] | null>(null)
  useEffect(() => {
    if (!enabled) return
    let live = true
    Promise.all([
      drivers().then((d) => new Set(d.filter((x) => x.installed).map((x) => x.kind)) as ReadonlySet<string>).catch(() => null),
      webSeats().then((l) => l.seats.map((s) => ({ id: s.id, name: s.name }))).catch(() => []),
    ]).then(([installed, seats]) => live && setRows(targetRows(installed, seats, kunName)))
    return () => {
      live = false
    }
  }, [enabled, kunName])
  return rows
}
