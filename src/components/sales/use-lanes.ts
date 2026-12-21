"use client"

// sales — the outreach lanes, read once when the Queue tab opens (they change by days, so no lease). Null until read, outside the app, or when unreadable.
import { useEffect, useState } from "react"

import { useInMachine } from "../shell/content"
import { salesLanes } from "./lanes-actions"
import type { LaneRow } from "./types"

export function useLanes(): LaneRow[] | null {
  const inApp = useInMachine()
  const [rows, setRows] = useState<LaneRow[] | null>(null)
  useEffect(() => {
    if (inApp !== true) return
    let live = true
    void salesLanes().then((r) => live && setRows(r))
    return () => {
      live = false
    }
  }, [inApp])
  return rows
}
