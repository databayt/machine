// calendar — the editor's form: a slot makes a form, an event reads into one, and a form makes what rust takes. Times typed by
// hand are checked here and again in rust. No React, no Tauri: node --test src/components/calendar/form.test.ts
import { DEFAULT_MINUTES } from "./config.ts"
import { addDays, parseDay, type Day } from "./days.ts"
import { instantOf, isoOf, localParts, spanOf } from "./zone.ts"
import type { CalEvent, Draft } from "./types.ts"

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

/** Whether the mailbox may change the event: it has no guests, or the mailbox organizes it. */
export function editable(ev: CalEvent, address: string, calendarReadOnly = false): boolean {
  if (calendarReadOnly || ev.complex) return false
  if (!ev.guests.length) return true
  return !!ev.organizer && ev.organizer.addr.toLowerCase() === address.toLowerCase()
}
