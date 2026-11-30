// server — the pure half: what a status means for the screen (no React, no IPC, so node can test it).
import { copy } from "./config.ts"
import type { RunnerStatus, ServerStatus } from "./types.ts"

/** The times the screen may stay lit before it goes dark (the same four Rust accepts). */
export const MINUTES = [5, 10, 15, 30] as const
export type Minutes = (typeof MINUTES)[number]

export const DEFAULT_MINUTES: Minutes = 10

/** Only one of the four is a time; anything else (a stray number, text, null) is not. */
export const validMinutes = (n: unknown): n is Minutes => typeof n === "number" && (MINUTES as readonly number[]).includes(n)

/** The time to show: the saved one when it is valid, else ten. */
export const minutesOr = (n: unknown): Minutes => (validMinutes(n) ? n : DEFAULT_MINUTES)

const pick = (c: { en: string; ar: string }, isAr: boolean): string => (isAr ? c.ar : c.en)
const fill = (text: string, values: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "")

/** "10 minutes" / "10 دقائق" in the language's own plural form. */
export function minutesText(n: number, isAr: boolean): string {
  const u = copy.unit
  if (n === 1) return pick(u.one, isAr)
  if (n === 2 && isAr) return u.two.ar
  const form = isAr && n >= 3 && n <= 10 ? u.few : u.many
  return fill(pick(form, isAr), { n: String(n) })
}

export type ServerState = "unknown" | "unsupported" | "off" | "on" | "on-idle"

/** The switch's reading. An unknown answer is not applied; applied with nothing keeping it awake is "on-idle". */
export function serverState(s: ServerStatus | null | undefined): ServerState {
  if (!s) return "unknown"
  if (!s.supported) return "unsupported"
  if (!s.applied) return "off"
  return s.presence ? "on" : "on-idle"
}

/** The one status line. Off, unsupported and unknown each say so; applied lists what holds and what is missing. */
export function statusLine(s: ServerStatus | null | undefined, isAr: boolean): string {
  const state = serverState(s)
  if (!s || state === "unknown") return pick(copy.unreadable, isAr)
  if (state === "unsupported") return s.error ?? pick(copy.unsupported, isAr)
  if (state === "off") return pick(copy.line.off, isAr)
  const { mains, battery } = s.displayMinutes
  const n = mains ?? battery
  const parts: string[] = []
  if (n !== null && n !== undefined) {
    const values = { n: minutesText(n, isAr), m: minutesText(battery ?? n, isAr) }
    let key: keyof typeof copy.line = "dark"
    if (mains !== null && battery !== null) key = mains === battery ? "dark" : "darkBoth"
    else if (mains !== null) key = "darkMains"
    else key = "darkBattery"
    parts.push(fill(pick(copy.line[key], isAr), values))
  }
  parts.push(pick(s.presence ? copy.line.awake : copy.line.notAwake, isAr))
  parts.push(pick(s.savedBefore ? copy.line.saved : copy.line.notSaved, isAr))
  if (s.lockMessage) parts.push(pick(copy.line.message, isAr))
  return parts.join(" · ")
}

export interface RunnerView {
  /** The switch position: on only when installed and loaded on a supported system. */
  checked: boolean
  /** Unknown or older: the switch is shown off and cannot be pressed. */
  disabled: boolean
  /** An older kun without the verbs: one muted line says so. */
  old: boolean
}

/** An unknown runner is off and disabled; an older kun (no verbs) is the same with one line. */
export function runnerView(r: RunnerStatus | null | undefined): RunnerView {
  if (!r) return { checked: false, disabled: true, old: false }
  if (!r.available) return { checked: false, disabled: true, old: true }
  if (!r.supported) return { checked: false, disabled: true, old: false }
  return { checked: r.installed && r.loaded, disabled: false, old: false }
}
