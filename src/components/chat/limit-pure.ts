// chat — a usage limit seen from the page: is this failure one, when does it lift, the timer that resumes the chat, and the
// usage bar's numbers. Pure: no React, no IPC (node --test src/components/chat/limit.test.ts).
// Rust classifies the same texts (driver::classify_unavailable); the page needs the end as a time, so it reads it again.

/** A run that ended on a usage limit: `at` is when it lifts (ms since 1970; null when the words name no time), `label` as the app said it. */
export interface LimitHit {
  at: number | null
  label: string | null
}

/** Resume this long after the reset, so the window is surely open. */
export const RESUME_PAD_MS = 30_000

const NEEDLES = ["you've hit your", "you've reached your", "usage limit reached", "out of usage credits", "out of extra usage", "spend limit reached"]
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]

/** The limit a failure's words mean, or null when it is not one. */
export function limitOf(raw: string, now: number): LimitHit | null {
  const text = raw.replace(/[‘’]/g, "'").trim()
  if (!text || text.length > 600) return null
  const seat = /^limit:\s*([\s\S]*)$/i.exec(text)
  const low = text.toLowerCase()
  if (!seat && !NEEDLES.some((n) => low.includes(n))) return null
  let label: string | null = null
  if (seat) label = seat[1]!.trim() || null
  else {
    const i = low.indexOf("resets ")
    if (i >= 0) {
      const rest = text.slice(i + "resets ".length)
      const cut = rest.search(/[·\n|]/)
      label = (cut < 0 ? rest : rest.slice(0, cut)).trim() || null
    }
  }
  return { at: label ? parseReset(label, now) : null, label }
}

type Parts = { y: number; mo: number; d: number; h: number; mi: number; s: number }

function partsOf(ms: number, zone?: string): Parts {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
  const o: Record<string, number> = {}
  for (const p of f.formatToParts(new Date(ms))) if (p.type !== "literal") o[p.type] = Number(p.value)
  return { y: o.year!, mo: o.month!, d: o.day!, h: o.hour! % 24, mi: o.minute!, s: o.second! }
}

/** The zone's offset from UTC at an instant, in ms. */
function offsetAt(ms: number, zone?: string): number {
  const p = partsOf(ms, zone)
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000
}

/** The instant a wall clock (in the zone) shows. */
export function wallToInstant(y: number, mo: number, d: number, h: number, mi: number, zone?: string): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi)
  const first = guess - offsetAt(guess, zone)
  return guess - offsetAt(first, zone)
}

const validZone = (z: string): string | undefined => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: z })
    return z
  } catch {
    return undefined
  }
}

/**
 * When the words say a limit lifts: an ISO time, or a time of day ("9pm", "9:30 pm", "21:00") with an optional date ("Dec 15")
 * and an optional zone in brackets ("(Asia/Riyadh)"; this computer's zone otherwise). Null for words with no time ("tomorrow").
 */
export function parseReset(text: string, now: number): number | null {
  const iso = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?/.exec(text)
  if (iso) {
    const t = Date.parse(iso[0])
    return Number.isFinite(t) ? t : null
  }
  const zoneName = /\(([A-Za-z_]+(?:\/[A-Za-z_+\-0-9]+)*)\)/.exec(text)?.[1]
  const zone = zoneName ? validZone(zoneName) : undefined
  const clock = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(text) ?? /\b([01]?\d|2[0-3]):([0-5]\d)\b()/.exec(text)
  if (!clock) return null
  let h = Number(clock[1])
  const mi = clock[2] ? Number(clock[2]) : 0
  const mer = clock[3]?.toLowerCase()
  if (mer) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (mer === "pm" ? 12 : 0)
  }
  const today = partsOf(now, zone)
  const dated = new RegExp(`\\b(${MONTHS.join("|")})[a-z]*\\.?\\s+(\\d{1,2})\\b`, "i").exec(text)
  if (dated) {
    const mo = MONTHS.indexOf(dated[1]!.toLowerCase()) + 1
    const d = Number(dated[2])
    let at = wallToInstant(today.y, mo, d, h, mi, zone)
    if (at < now - 86_400_000) at = wallToInstant(today.y + 1, mo, d, h, mi, zone)
    return at
  }
  let at = wallToInstant(today.y, today.mo, today.d, h, mi, zone)
  if (at <= now) at = wallToInstant(today.y, today.mo, today.d + 1, h, mi, zone)
  return at
}

/** "9:00 PM" for a reset today, "Mon 9:00 PM" later, in the person's zone (or `zone`, for a test). */
export function clockLabel(at: number, now: number, isAr: boolean, zone?: string): string {
  const loc = isAr ? "ar" : "en-US"
  const time = new Intl.DateTimeFormat(loc, { hour: "numeric", minute: "2-digit", timeZone: zone }).format(new Date(at))
  if (at - now < 20 * 3_600_000) return time
  const day = new Intl.DateTimeFormat(loc, { weekday: "short", timeZone: zone }).format(new Date(at))
  return `${day} ${time}`
}

// ---- resume at reset: what survives a restart ----

/** One chat waiting for its limit to lift: the session to continue and when (ms) the limit lifts. */
export interface Arm {
  session: string
  at: number
}

export const ARMS_KEY = "kun.chat.limitResume"

export function parseArms(json: string | null): Arm[] {
  if (!json) return []
  try {
    const v: unknown = JSON.parse(json)
    if (!Array.isArray(v)) return []
    return v.filter((a): a is Arm => !!a && typeof a.session === "string" && a.session.length > 0 && typeof a.at === "number" && Number.isFinite(a.at))
  } catch {
    return []
  }
}

export const withArm = (arms: readonly Arm[], arm: Arm): Arm[] => [...arms.filter((a) => a.session !== arm.session), arm]
export const withoutArm = (arms: readonly Arm[], session: string): Arm[] => arms.filter((a) => a.session !== session)
export const armFor = (arms: readonly Arm[], session: string): Arm | null => arms.find((a) => a.session === session) ?? null

/** Ms until the resume (0: due now). */
export const delayOf = (arm: Arm, now: number): number => Math.max(0, arm.at + RESUME_PAD_MS - now)

// ---- the usage bar ----

/** The file the kun statusline writes (`~/.kun/limits.json`), as `plugin:limits|limits` returns it. */
export interface LimitsFile {
  updated_at: number
  five_hour?: { used_percentage: number; resets_at?: number | null } | null
  seven_day?: { used_percentage: number; resets_at?: number | null } | null
}

export type Shade = "ok" | "warn" | "hot"

export interface BarRow {
  /** 0 to 100, whole. */
  pct: number
  shade: Shade
  /** Unix seconds, or null. */
  resetsAt: number | null
}

/** A file older than this says nothing about now. */
export const STALE_SEC = 6 * 3600

/** Green below 80, amber from 80, red from 95. */
export const shadeOf = (pct: number): Shade => (pct >= 95 ? "hot" : pct >= 80 ? "warn" : "ok")

function row(w: LimitsFile["five_hour"], nowSec: number): BarRow | null {
  if (!w || typeof w.used_percentage !== "number" || !Number.isFinite(w.used_percentage)) return null
  const resetsAt = typeof w.resets_at === "number" && Number.isFinite(w.resets_at) ? w.resets_at : null
  // A window that has reset since the file was written is unknown, not full.
  if (resetsAt !== null && resetsAt <= nowSec) return null
  const pct = Math.min(100, Math.max(0, Math.round(w.used_percentage)))
  return { pct, shade: shadeOf(pct), resetsAt }
}

/** What the bar shows, or null (no file, a stale one, or no window left to show). */
export function barOf(file: LimitsFile | null, nowSec: number): { five: BarRow | null; week: BarRow | null } | null {
  if (!file || typeof file.updated_at !== "number" || nowSec - file.updated_at > STALE_SEC) return null
  const five = row(file.five_hour, nowSec)
  const week = row(file.seven_day, nowSec)
  return five || week ? { five, week } : null
}
