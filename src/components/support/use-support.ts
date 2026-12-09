"use client"

// support — the loop's state loads once the app is known, then stays current: Rust reads it every half minute while this
// window holds a lease and sends `support://live` only when it changed. After an action the page calls `reload`.
import { useLive } from "@/lib/use-live"

import { useInMachine } from "../shell/content"
import { supportState, supportWatch } from "./actions"
import type { SupportState } from "./types"

const REFRESH_MS = 30_000

export function useSupport() {
  const inApp = useInMachine()
  const { value, loaded, now, reload } = useLive<SupportState>({
    event: "support://live",
    load: supportState,
    watch: supportWatch,
    renewMs: REFRESH_MS,
    enabled: inApp === true,
  })
  return { inApp, state: value, failed: loaded && value === null, now, reload }
}
