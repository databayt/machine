"use client"

// terminal — the sessions, live, as every terminal screen reads them.
import { useEffect, useState } from "react"

import { onTerminalSessions, terminalList, type TerminalList } from "./actions"

/** The sessions, live: the Rust registry on mount, then every `terminal://sessions` event. */
export function useSessions(enabled: boolean): TerminalList | null {
  const [list, setList] = useState<TerminalList | null>(null)
  useEffect(() => {
    if (!enabled) return
    let dead = false
    let off: (() => void) | undefined
    ;(async () => {
      off = await onTerminalSessions((l) => !dead && setList(l))
      if (dead) return off()
      const first = await terminalList().catch(() => ({ sessions: [], active: null, window: false }))
      // An event that raced the first read is newer; keep it.
      if (!dead) setList((cur) => cur ?? first)
    })()
    return () => {
      dead = true
      off?.()
    }
  }, [enabled])
  return list
}
