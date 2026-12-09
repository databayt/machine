"use client"

// report — the pause after a report is sent, so Send comes back by itself.
import * as React from "react"

/** True while the cooldown `until` (epoch ms) is running; the timer records the lapse so Send comes back by itself. */
export function useCooldown(until: number | null): boolean {
  const [lapsed, setLapsed] = React.useState<number | null>(null)
  React.useEffect(() => {
    if (until === null) return
    const id = setTimeout(
      () => setLapsed(until),
      Math.max(0, until - Date.now()) + 50
    )
    return () => clearTimeout(id)
  }, [until])
  return until !== null && lapsed !== until
}
