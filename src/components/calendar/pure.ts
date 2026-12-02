// calendar — pure view math (no React, no Tauri): node --test src/components/calendar/pure.test.ts
//
// A day is the text `YYYY-MM-DD`; a clock time is minutes from midnight. Instants come from rust as
// RFC 3339 UTC text and are shown in a zone `tz` (the person's own, an IANA name). Everything takes
// `tz` and `now` as arguments, so a test gives the same answer on any computer.
import {
  BOXES,
  copy,
  DEFAULT_MINUTES,
  MIN_DRAW_MINUTES,
  VIEWS,
  WEEK_START,
  type BoxId,
  type ErrorCode,
  type Text,
  type View,
} from "./config.ts"
import type { Answer, CalEvent, Draft, Guest } from "./types.ts"

export type Day = string

const DAY_MS = 86_400_000

// ---- days ----

/** The day `text` names, or null. Dates that do not exist (`2026-02-30`) are not days. */
export function parseDay(text: string | null | undefined): Day | null {
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null
  const [y, m, d] = text.split("-").map(Number)
  const t = Date.UTC(y, m - 1, d)
  return epochToDay(Math.floor(t / DAY_MS)) === text ? text : null
}

function toEpoch(day: Day): number {
  const [y, m, d] = day.split("-").map(Number)
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS)
}

function epochToDay(n: number): Day {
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

// ---- zones ----

const formats = new Map<string, Intl.DateTimeFormat>()

function format(tz: string): Intl.DateTimeFormat {
  let f = formats.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
    formats.set(tz, f)
  }
  return f
}

/** Whether `tz` is a zone this runtime knows. */
export function zoneOk(tz: string): boolean {
  try {
    format(tz)
    return true
  } catch {
    return false
  }
}

/** The person's own zone; UTC when the runtime cannot say. */
export function localZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    return tz && zoneOk(tz) ? tz : "UTC"
  } catch {
    return "UTC"
  }
}

/** Minutes east of UTC at the instant `ms` in `tz`. */
export function offsetAt(ms: number, tz: string): number {
  const seconds = Math.floor(ms / 1000) * 1000
  const parts = format(tz).formatToParts(new Date(seconds))
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const wall = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour") % 24, n("minute"), n("second"))
  return Math.round((wall - seconds) / 60_000)
}

/** The day and minute-of-day the instant `ms` shows in `tz`. */
export function localParts(ms: number, tz: string): { day: Day; minutes: number } {
  const shifted = ms + offsetAt(ms, tz) * 60_000
  const day = epochToDay(Math.floor(shifted / DAY_MS))
  return { day, minutes: Math.floor((((shifted % DAY_MS) + DAY_MS) % DAY_MS) / 60_000) }
}

/** The instant a wall-clock time shows in `tz`. A time the clocks skip is read by the offset before. */
export function instantOf(day: Day, minutes: number, tz: string): number {
  const wall = toEpoch(day) * DAY_MS + minutes * 60_000
  const before = offsetAt(wall - DAY_MS, tz)
  const after = offsetAt(wall + DAY_MS, tz)
  const fits = [before, after].filter((o, i, all) => all.indexOf(o) === i).map((o) => ({ o, at: wall - o * 60_000 })).filter((c) => offsetAt(c.at, tz) === c.o)
  // Shown twice (clocks go back): the first. Never shown (clocks skip ahead): by the offset before.
  return fits.length ? Math.min(...fits.map((c) => c.at)) : wall - before * 60_000
}

/** `2026-12-20T09:00:00Z`, the form rust takes. */
export function isoOf(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z")
}

export function todayIn(tz: string, now: number): Day {
  return localParts(now, tz).day
}

// ---- events on days ----

export interface Span {
  startDay: Day
  /** The last day it touches (inclusive). */
  endDay: Day
  startMin: number
  endMin: number
  allDay: boolean
}

/** Where an event sits on the person's calendar. An event that ends at midnight ends the day before. */
export function spanOf(ev: Pick<CalEvent, "start" | "end" | "allDay">, tz: string): Span {
  if (ev.allDay) {
    const startDay = ev.start.slice(0, 10)
    const last = addDays(ev.end.slice(0, 10), -1)
    return { startDay, endDay: last < startDay ? startDay : last, startMin: 0, endMin: 1440, allDay: true }
  }
  const s = localParts(Date.parse(ev.start), tz)
  const e = localParts(Math.max(Date.parse(ev.end), Date.parse(ev.start)), tz)
  if (e.minutes === 0 && e.day > s.day) return { startDay: s.day, endDay: addDays(e.day, -1), startMin: s.minutes, endMin: 1440, allDay: false }
  return { startDay: s.day, endDay: e.day, startMin: s.minutes, endMin: e.day === s.day ? Math.max(e.minutes, s.minutes) : e.minutes, allDay: false }
}

export function occursOn(span: Span, day: Day): boolean {
  return span.startDay <= day && day <= span.endDay
}

/** The part of a span that falls on `day`, as minutes of that day. */
export function clipToDay(span: Span, day: Day): { startMin: number; endMin: number } {
  return { startMin: span.startDay < day ? 0 : span.startMin, endMin: span.endDay > day ? 1440 : span.endMin }
}

export interface Placed {
  id: string
  /** The column it takes, from 0. */
  col: number
  /** How many columns its cluster of overlapping events has. */
  cols: number
}

/**
 * Side-by-side columns for the events of one day: overlapping events share the width, an event that
 * ends before the next begins starts a new cluster. An event is counted at least `minLen` minutes
 * long, since that is how tall it is drawn.
 */
export function layoutDay(items: { id: string; startMin: number; endMin: number }[], minLen = MIN_DRAW_MINUTES): Placed[] {
  const sorted = items
    .map((i) => ({ ...i, end: Math.max(i.endMin, i.startMin + minLen) }))
    .sort((a, b) => a.startMin - b.startMin || b.end - a.end || a.id.localeCompare(b.id))
  const out: Placed[] = []
  let cluster: Placed[] = []
  let columns: number[] = []
  let clusterEnd = -1
  const flush = () => {
    for (const p of cluster) p.cols = columns.length
    out.push(...cluster)
    cluster = []
    columns = []
  }
  for (const it of sorted) {
    if (cluster.length && it.startMin >= clusterEnd) flush()
    let col = columns.findIndex((end) => end <= it.startMin)
    if (col === -1) col = columns.length
    columns[col] = it.end
    clusterEnd = Math.max(clusterEnd, it.end)
    cluster.push({ id: it.id, col, cols: 1 })
  }
  flush()
  return out
}

/** A key for an occurrence that is stable across renders (a series' occurrences share `href`). */
export const keyOf = (ev: Pick<CalEvent, "href" | "uid" | "start">): string => `${ev.href || ev.uid}@${ev.start}`

/** Events that touch `day`, all-day first, then by start. */
export function eventsOn(events: CalEvent[], day: Day, tz: string): CalEvent[] {
  return events
    .filter((e) => occursOn(spanOf(e, tz), day))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title))
}

// ---- what to fetch ----

/** The days a view draws. */
export function visibleDays(view: View, day: Day, weekStart: number): Day[] {
  if (view === "day") return [day]
  if (view === "week") return weekDays(day, weekStart)
  return monthGrid(day, weekStart).weeks.flat()
}

/** The window to ask rust for: from the first visible midnight to the last visible midnight's end. */
export function rangeFor(view: View, day: Day, weekStart: number, tz: string): { from: string; to: string } {
  const days = visibleDays(view, day, weekStart)
  return { from: isoOf(instantOf(days[0], 0, tz)), to: isoOf(instantOf(addDays(days[days.length - 1], 1), 0, tz)) }
}

/** The day one step before or after: a day, a week, or a month. */
export function shiftDay(view: View, day: Day, dir: -1 | 1): Day {
  if (view === "day") return addDays(day, dir)
  if (view === "week") return addDays(day, 7 * dir)
  return addMonths(day, dir)
}

// ---- the address ----

export interface Query {
  view: View
  day: Day
  box: BoxId
}

type Params = { get(name: string): string | null }

/** The view, day and mailbox the address names; anything missing or odd falls back (week, today, hi). */
export function readQuery(params: Params, today: Day): Query {
  const v = params.get("view")
  const view = (VIEWS as readonly string[]).includes(v ?? "") ? (v as View) : "week"
  // `item` is what the sidebar's generic leaf link carries.
  const b = params.get("box") ?? params.get("item")
  const box = BOXES.find((x) => x.id === b)?.id ?? BOXES[0].id
  return { view, day: parseDay(params.get("d")) ?? today, box }
}

export function hrefFor(lang: string, q: Query): string {
  return `/${lang}/calendar/?view=${q.view}&d=${q.day}&box=${q.box}`
}

export const addressOf = (box: BoxId): string => BOXES.find((b) => b.id === box)?.address ?? BOXES[0].address

/** The mailbox a department opens first: sales and business → sales, everyone else → hi. */
export function defaultBox(department: string | null | undefined): BoxId {
  const d = (department ?? "").trim().toLowerCase()
  return d === "sales" || d === "business" ? "sales" : "hi"
}

// ---- the editor ----

export interface Form {
  title: string
  startDay: Day
  startTime: string
  /** Inclusive for an all-day event. */
  endDay: Day
  endTime: string
  allDay: boolean
  location: string
  description: string
  /** Addresses, split by commas, semicolons or spaces. */
  guests: string
}

export const hhmm = (minutes: number): string => {
  const m = Math.max(0, Math.min(1439, Math.round(minutes)))
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
}

export function parseHhmm(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text.trim())
  if (!m) return null
  const [h, min] = [Number(m[1]), Number(m[2])]
  return h < 24 && min < 60 ? h * 60 + min : null
}

/** The addresses typed in a guests line: split on commas, semicolons and whitespace; blanks gone. */
export function splitGuests(line: string): string[] {
  return line
    .split(/[,;\s،؛]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** A new event that starts at `minutes` on `day` and runs `length` minutes (a day ends at midnight). */
export function emptyForm(day: Day, minutes: number, length = DEFAULT_MINUTES): Form {
  const start = Math.min(Math.max(0, minutes), 1439)
  const end = start + length
  return {
    title: "",
    startDay: day,
    startTime: hhmm(start),
    endDay: end >= 1440 ? addDays(day, 1) : day,
    endTime: hhmm(end % 1440),
    allDay: false,
    location: "",
    description: "",
    guests: "",
  }
}

/** A new all-day event on `day`. */
export const emptyAllDay = (day: Day): Form => ({ ...emptyForm(day, 540), allDay: true, endDay: day })

export function eventToForm(ev: CalEvent, tz: string): Form {
  const s = spanOf(ev, tz)
  if (ev.allDay) {
    return {
      title: ev.title,
      startDay: s.startDay,
      startTime: "09:00",
      endDay: s.endDay,
      endTime: "10:00",
      allDay: true,
      location: ev.location,
      description: ev.description,
      guests: ev.guests.map((g) => g.addr).join(", "),
    }
  }
  const end = localParts(Date.parse(ev.end), tz)
  return {
    title: ev.title,
    startDay: s.startDay,
    startTime: hhmm(s.startMin),
    endDay: end.day,
    endTime: hhmm(end.minutes),
    allDay: false,
    location: ev.location,
    description: ev.description,
    guests: ev.guests.map((g) => g.addr).join(", "),
  }
}

/** What to send rust, or null while the form cannot be an event (no title, the end not after the start). */
export function formToDraft(f: Form, tz: string): Draft | null {
  const title = f.title.trim()
  const startDay = parseDay(f.startDay)
  const endDay = parseDay(f.endDay)
  if (!title || !startDay || !endDay) return null
  const common = { title, location: f.location.trim(), description: f.description.trim(), guests: splitGuests(f.guests), zone: tz }
  if (f.allDay) {
    if (endDay < startDay) return null
    return { ...common, allDay: true, start: startDay, end: addDays(endDay, 1) }
  }
  const s = parseHhmm(f.startTime)
  const e = parseHhmm(f.endTime)
  if (s === null || e === null) return null
  const start = instantOf(startDay, s, tz)
  const end = instantOf(endDay, e, tz)
  if (end <= start) return null
  return { ...common, allDay: false, start: isoOf(start), end: isoOf(end) }
}

// ---- words ----

const numerals = (lang: string) => (lang === "ar" ? "ar-u-nu-latn" : "en")

/** A day as `Sun, Dec 20`; the weekday alone with `{ weekday: "short" }`. Times are not involved, so UTC is exact. */
export function dayLabel(day: Day, lang: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }): string {
  return new Intl.DateTimeFormat(numerals(lang), { ...opts, timeZone: "UTC" }).format(new Date(toEpoch(day) * DAY_MS))
}

export const monthLabel = (day: Day, lang: string): string => dayLabel(day, lang, { month: "long", year: "numeric" })

/** The heading words of a view: the day, the week's span, or the month. */
export function viewLabel(view: View, day: Day, lang: string, weekStart: number): string {
  if (view === "day") return dayLabel(day, lang, { weekday: "long", month: "long", day: "numeric", year: "numeric" })
  if (view === "month") return monthLabel(day, lang)
  const days = weekDays(day, weekStart)
  return `${dayLabel(days[0], lang, { month: "short", day: "numeric" })} – ${dayLabel(days[6], lang, { month: "short", day: "numeric", year: "numeric" })}`
}

/** `9:00 AM`, in `tz`. */
export function timeLabel(ms: number, tz: string, lang: string): string {
  return new Intl.DateTimeFormat(numerals(lang), { hour: "numeric", minute: "2-digit", timeZone: tz }).format(new Date(ms))
}

/** The hour mark of a day column (`9 AM`). */
export function hourLabel(hour: number, lang: string): string {
  return new Intl.DateTimeFormat(numerals(lang), { hour: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(2000, 0, 1, hour)))
}

/** When an event is, in words: the time range, or the days of an all-day one. */
export function whenText(ev: Pick<CalEvent, "start" | "end" | "allDay">, tz: string, lang: string, allDayWord: string): string {
  const s = spanOf(ev, tz)
  const days = s.startDay === s.endDay ? dayLabel(s.startDay, lang) : `${dayLabel(s.startDay, lang)} – ${dayLabel(s.endDay, lang)}`
  if (ev.allDay) return `${days} · ${allDayWord}`
  const a = timeLabel(Date.parse(ev.start), tz, lang)
  const b = timeLabel(Date.parse(ev.end), tz, lang)
  return s.startDay === s.endDay ? `${days} · ${a} – ${b}` : `${dayLabel(s.startDay, lang)} ${a} – ${dayLabel(s.endDay, lang)} ${b}`
}

/** The words for an error from rust. Anything unknown is the general failure; a password is never in it. */
export function errorText(err: unknown): Text {
  const code = typeof err === "string" ? err : err instanceof Error ? err.message : ""
  return code in copy.errors ? copy.errors[code as ErrorCode] : copy.errors.failed
}

export function errorCode(err: unknown): string {
  const code = typeof err === "string" ? err : err instanceof Error ? err.message : ""
  return code in copy.errors ? code : "failed"
}

export const statusText = (a: Answer): Text => copy.status[a]

/** Guests by answer, for a one-line summary. */
export function guestCounts(guests: Guest[]): Record<Answer, number> {
  const out: Record<Answer, number> = { none: 0, accepted: 0, tentative: 0, declined: 0 }
  for (const g of guests) out[g.answer] += 1
  return out
}

/** Whether the mailbox may change the event: it has no guests, or the mailbox organizes it. */
export function editable(ev: CalEvent, address: string, calendarReadOnly = false): boolean {
  if (calendarReadOnly || ev.complex) return false
  if (!ev.guests.length) return true
  return !!ev.organizer && ev.organizer.addr.toLowerCase() === address.toLowerCase()
}

// ---- the agenda ----

/** What is left of the next `days` days (today first), from `now`: running and upcoming, soonest first. */
export function agendaOf(events: CalEvent[], now: number, tz: string, days = 1): CalEvent[] {
  const today = todayIn(tz, now)
  const last = addDays(today, Math.max(1, days) - 1)
  return events
    .filter((e) => {
      const s = spanOf(e, tz)
      if (s.endDay < today || s.startDay > last || e.cancelled) return false
      return e.allDay ? true : Date.parse(e.end) > now
    })
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start))
}
