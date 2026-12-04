// terminal — a card's health dot: colour, tooltip and where a click goes. Pure, so node can test it.
import { levelDot, levelShort } from "../readiness/level.ts"
import type { GateLevel } from "../readiness/types.ts"

export type Health = {
  level: "green" | "orange" | "red" | "unknown"
  missing: { id: string; title: { en: string; ar: string }; stage: string }[]
}

/** A seat's config step: the one whose your-turn page needs the compiled instructions pasted. */
export const isSeatConfigStep = (id: string): boolean => /^seat\.[a-z0-9-]+\.config$/.test(id)

/** The dot's Tailwind classes (size, shape, colour). */
export const dotClass = (level: GateLevel): string => `size-2 shrink-0 rounded-full ${levelDot[level]}`

/** Tooltip: the level in words, then the first three missing step titles when it is not green. */
export function dotTitle(h: Health, isAr: boolean): string {
  const count = h.missing.length
  const head = levelShort({ level: h.level, coreFailing: h.level === "red" ? h.missing : [], extraFailing: h.level === "orange" ? h.missing : [] } as never, isAr)
  if (h.level === "green" || h.level === "unknown" || count === 0) return head
  const names = h.missing.slice(0, 3).map((m) => (isAr ? m.title.ar : m.title.en) || m.id)
  return `${head}\n${names.join("\n")}${count > 3 ? "\n…" : ""}`
}

/** Where a click on a not-green card goes: the setup page on the first missing step; null when nothing is missing or green. */
export function setupHref(h: Health | undefined, lang: string): string | null {
  if (!h || (h.level !== "red" && h.level !== "orange")) return null
  const m = h.missing[0]
  if (!m) return null
  return `/${lang}/setup/?stage=${encodeURIComponent(m.stage)}&step=${encodeURIComponent(m.id)}`
}
