"use client"

// sales — the outreach line as the screens use it: kept current by Rust (every minute while a window holds the lease) and changed
// only through `act`, which resolves with the line as it is after and puts that straight on the screen.
import { useCallback } from "react"

import { useInMachine } from "../shell/content"
import { lineAct, lineState, lineWatch } from "./actions"
import type { LineChange } from "./line-pure"
import type { LineState } from "./types"
import { useKept } from "./use-kept"

export function useLine() {
  const inApp = useInMachine()
  const { value: line, error, reload, update } = useKept<LineState>({ event: "sales-line://live", read: lineState, watch: lineWatch, enabled: inApp === true })
  const act = useCallback(
    async (change: LineChange) => {
      const next = await lineAct(change)
      update(() => next)
      return next
    },
    [update],
  )
  return { inApp, line, error, reload, act }
}
