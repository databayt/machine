"use client"

// memory — the open facts of this computer (all three tabs), asked again on `reload`. Null until the first answer
// and outside the app.
import { useCallback, useEffect, useState } from "react"

import { listMemory } from "./actions"
import type { MemoryRow } from "./types"

export function useMemory(enabled: boolean): { rows: MemoryRow[] | null; reload: () => void } {
  const [rows, setRows] = useState<MemoryRow[] | null>(null)
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    if (!enabled) return
    let live = true
    listMemory()
      .then((l) => live && setRows(l))
      .catch(() => live && setRows((r) => r ?? []))
    return () => {
      live = false
    }
  }, [enabled, version])

  return { rows: enabled ? rows : null, reload }
}
