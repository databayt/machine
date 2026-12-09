// calendar — days as text (`YYYY-MM-DD`): adding, weeks, months and the days a view draws. No React, no Tauri, no clock:
// node --test src/components/calendar/days.test.ts
import { WEEK_START, type View } from "./config.ts"

export type Day = string

export const DAY_MS = 86_400_000

// ---- days ----

/** The day `text` names, or null. Dates that do not exist (`2026-02-30`) are not days. */
export function parseDay(text: string | null | undefined): Day | null {
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null
  const [y, m, d] = text.split("-").map(Number)
  const t = Date.UTC(y, m - 1, d)
  return epochToDay(Math.floor(t / DAY_MS)) === text ? text : null
}

export function toEpoch(day: Day): number {
  const [y, m, d] = day.split("-").map(Number)
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS)
}

export function epochToDay(n: number): Day {
  const t = new Date(n * DAY_MS)
  const p = (v: number, w = 2) => String(v).padStart(w, "0")
  return `${p(t.getUTCFullYear(), 4)}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}`
}

export function addDays(day: Day, n: number): Day {
  return epochToDay(toEpoch(day) + n)
}

/** Days from `a` to `b` (negative when `b` is earlier). */
export function daysBetween(a: Day, b: Day): number {
  return toEpoch(b) - toEpoch(a)
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(day: Day): number {
  return (((toEpoch(day) + 4) % 7) + 7) % 7
}

/** The first day of the week `day` is in, for a week that starts on `weekStart` (0 = Sunday). */
export function startOfWeek(day: Day, weekStart: number): Day {
  return addDays(day, -((weekdayOf(day) - weekStart + 7) % 7))
}

export function weekDays(day: Day, weekStart: number): Day[] {
  const first = startOfWeek(day, weekStart)
  return Array.from({ length: 7 }, (_, i) => addDays(first, i))
}

/** `n` months from `day`, the day of the month clamped to the shorter month (Jan 31 + 1 = Feb 28). */
export function addMonths(day: Day, n: number): Day {
  const [y, m, d] = day.split("-").map(Number)
  const index = y * 12 + (m - 1) + n
  const ny = Math.floor(index / 12)
  const nm = (index % 12) + 1
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  return `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`
}

export const monthOf = (day: Day): string => day.slice(0, 7)

export interface MonthGrid {
  /** Weeks of seven days, from the week that holds the 1st to the week that holds the last. */
  weeks: Day[][]
  /** `YYYY-MM` the grid shows. */
  month: string
}

export function monthGrid(day: Day, weekStart: number): MonthGrid {
  const first = `${monthOf(day)}-01`
  const last = addDays(addMonths(first, 1), -1)
  const weeks: Day[][] = []
  for (let w = startOfWeek(first, weekStart); w <= last; w = addDays(w, 7)) {
    weeks.push(weekDays(w, weekStart))
  }
  return { weeks, month: monthOf(day) }
}

/** The week start for a language (Saturday for Arabic, Monday for English; see config). */
export const weekStartFor = (lang: string): number => (lang === "ar" ? WEEK_START.ar : WEEK_START.en)

/** The days a view draws. */
export function visibleDays(view: View, day: Day, weekStart: number): Day[] {
  if (view === "day") return [day]
  if (view === "week") return weekDays(day, weekStart)
  return monthGrid(day, weekStart).weeks.flat()
}

/** The day one step before or after: a day, a week, or a month. */
export function shiftDay(view: View, day: Day, dir: -1 | 1): Day {
  if (view === "day") return addDays(day, dir)
  if (view === "week") return addDays(day, 7 * dir)
  return addMonths(day, dir)
}
