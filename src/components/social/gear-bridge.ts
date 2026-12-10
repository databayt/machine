"use client"

// social — the two small things the gear (gear/panel.tsx) and the Social tabs say to each other without importing each other's
// weight: `openGearSource` (the Queue's Edit asks the gear to show another tab, with its picks set) and `warmSocial` (the gear
// starts the Queue's reads before the tab is opened). Both are window events / cache calls: no state of their own.
import { useEffect } from "react"

import { prefetchQueue } from "./queue-cache"

const EVENT = "kun:gear-source"
export type GearSourceRequest = { source: string; picks?: Record<string, string> }

/** Asks the gear to show the tab that draws `source`, and to set these picks (group key → option value) when it has the groups. */
export const openGearSource = (r: GearSourceRequest) => void window.dispatchEvent(new CustomEvent<GearSourceRequest>(EVENT, { detail: r }))

/** The gear listens: `on` runs for every request. */
export function useGearSourceRequests(on: (r: GearSourceRequest) => void) {
  useEffect(() => {
    const h = (e: Event) => on((e as CustomEvent<GearSourceRequest>).detail)
    window.addEventListener(EVENT, h)
    return () => window.removeEventListener(EVENT, h)
  }, [on])
}

/** Loads the Social panel's code and starts the Queue's reads; cheap to call again. */
export function warmSocial() {
  void import("./panel")
  prefetchQueue()
}
