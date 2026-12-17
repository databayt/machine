// computer — how the page words dive's log, pure so node tests it.
import type { Phase } from "../dive/types"

/** How the end of a request is coloured. */
export function tone(phase: Phase): "muted" | "good" | "bad" {
  if (phase === "done") return "good"
  if (phase === "failed") return "bad"
  return "muted"
}

/** "14:05", or "Dec 15, 14:05" for another day, in the page's language. */
export function when(at: number, now: number, isAr: boolean): string {
  const d = new Date(at)
  const locale = isAr ? "ar" : "en"
  const time = d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
  if (new Date(now).toDateString() === d.toDateString()) return time
  return `${d.toLocaleDateString(locale, { month: "short", day: "numeric" })}, ${time}`
}
