// meeting — pure helpers (no React, no LiveKit): node --test src/components/meeting/pure.test.ts
import { copy, type Text } from "./config.ts"

/** The place an event carries when it is a Kun meeting. The calendar's switch writes it; `isMeeting` reads it. */
export const MEET_LOCATION = "Kun meeting · اجتماع كن"

/** An event is a meeting when its location starts with "Kun meeting" (the switch's text, or one typed by hand). */
export const isMeeting = (location: string | null | undefined): boolean => (location ?? "").trimStart().startsWith("Kun meeting")

/** `/ar/meeting/?uid=<event uid>&t=<title>`: the room is named from the event's UID by rust. */
export function meetingHref(lang: string, uid: string, title: string): string {
  return `/${lang}/meeting/?uid=${encodeURIComponent(uid)}&t=${encodeURIComponent(title)}`
}

/** The title a finished meeting's note gets. */
export const noteTitleFor = (t: string | null | undefined, lang: string): string => (t ?? "").trim() || copy.defaultTitle[lang === "ar" ? "ar" : "en"]

/** The letter on a tile without video. */
export function initialOf(name: string): string {
  const s = name.trim()
  if (!s) return "?"
  return [...s][0]!.toLocaleUpperCase()
}

/** How many columns a grid of `n` tiles uses: one alone, two up to four, three up to nine, then four. */
export function gridCols(n: number): 1 | 2 | 3 | 4 {
  return n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4
}

/** The words for a join error from rust (a string). The 503 text is translated; anything else is shown as sent. */
export function joinErrorText(err: unknown): Text {
  const s = typeof err === "string" ? err : err instanceof Error ? err.message : ""
  if (!s) return copy.failed
  if (/not set up on kun/i.test(s)) return copy.notSetUp
  return { en: s, ar: s }
}
