// calendar — the words: day, week, month and time labels (`Intl`), an event's time in words, error words and the answers. No
// React, no Tauri: node --test src/components/calendar/words.test.ts
import { copy, type ErrorCode, type Text, type View } from "./config.ts"
import { DAY_MS, toEpoch, weekDays, type Day } from "./days.ts"
import { spanOf } from "./zone.ts"
import type { Answer, CalEvent, Guest } from "./types.ts"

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

/** The big title of a view, in two weights: the month (or the full date of a day) bold, the year regular. */
export function titleParts(view: View, day: Day, lang: string, weekStart: number): { strong: string; rest: string } {
  const year = dayLabel(day, lang, { year: "numeric" })
  if (view === "day") return { strong: dayLabel(day, lang, { weekday: "long", month: "long", day: "numeric" }), rest: year }
  // A week is named for the month most of it falls in.
  const at = view === "week" ? weekDays(day, weekStart)[3] : day
  return { strong: dayLabel(at, lang, { month: "long" }), rest: dayLabel(at, lang, { year: "numeric" }) }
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
