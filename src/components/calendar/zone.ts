// calendar — the viewer's zone: where an instant falls on their clock, where an event sits on their days and which events
// touch a day. Instants come from rust as RFC 3339 UTC text and are shown in a zone `tz` (an IANA name). Everything takes `tz`
// and `now` as arguments, so a test gives the same answer on any computer. The time grid is drawn by rust (`day_columns`);
// the strips that follow the clock (today, the agenda) read the live lists here.
// node --test src/components/calendar/zone.test.ts
import { addDays, DAY_MS, epochToDay, toEpoch, visibleDays, type Day } from "./days.ts"
import type { View } from "./config.ts"
import type { CalEvent } from "./types.ts"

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


/** A key for an occurrence that is stable across renders (a series' occurrences share `href`). */
export const keyOf = (ev: Pick<CalEvent, "href" | "uid" | "start">): string => `${ev.href || ev.uid}@${ev.start}`

/** Events that touch `day`, all-day first, then by start. */
export function eventsOn(events: CalEvent[], day: Day, tz: string): CalEvent[] {
  return events
    .filter((e) => occursOn(spanOf(e, tz), day))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title))
}

/** The window to ask rust for: from the first visible midnight to the last visible midnight's end. */
export function rangeFor(view: View, day: Day, weekStart: number, tz: string): { from: string; to: string } {
  const days = visibleDays(view, day, weekStart)
  return { from: isoOf(instantOf(days[0], 0, tz)), to: isoOf(instantOf(addDays(days[days.length - 1], 1), 0, tz)) }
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

