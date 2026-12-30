// meeting — pure helpers (no React, no LiveKit): node --test src/components/meeting/pure.test.ts
import { copy, type Text } from "./config.ts"

/** The place an event carries when it is a Kun meeting. The calendar's switch writes it; `isMeeting` reads it. */
export const MEET_LOCATION = "Kun meeting · اجتماع كن"

/** The longest place an event may have (rust's `MAX_LOCATION`). */
export const MAX_LOCATION = 300

/** The place of a meeting that has a guest link: the switch's words, a dash, the link. */
export const meetingLocation = (guestUrl: string): string => {
  const out = `${MEET_LOCATION} — ${guestUrl}`
  // A link too long to fit is dropped rather than cut: half a link opens nothing.
  return out.length <= MAX_LOCATION ? out : MEET_LOCATION
}

/** The room of a guest link (`/<lang>/meet/machine-…`): kun makes this name from the event's uid, so it is not a uid itself. */
const GUEST_ROOM = /^machine-[0-9a-f]{24}$/

/**
 * The guest link with the event's uid in it. A browser guest does not use it; a teammate who pastes the link into the app
 * does: the room and the note are both found by the uid, and the room's name alone cannot give it back.
 */
export function withUid(guestUrl: string, uid: string): string {
  try {
    const u = new URL(guestUrl)
    u.searchParams.set("uid", uid)
    return u.toString()
  } catch {
    return guestUrl
  }
}

/** The room a guest link opens, when `raw` is one that carries no uid (made before `withUid`). */
export function guestRoomOf(raw: string): string | null {
  try {
    const u = new URL(raw.trim())
    const last = u.pathname.split("/").filter(Boolean).pop() ?? ""
    return u.protocol === "https:" && !u.searchParams.get("uid") && GUEST_ROOM.test(last) ? last : null
  } catch {
    return null
  }
}

/** The words an invitation carries, in both languages: no app and no account are needed to open the link. */
export function inviteText(title: string, url: string): string {
  const name = title.trim()
  return [name, `${copy.inviteLine.en}\n${url}`, copy.inviteLine.ar].filter(Boolean).join("\n\n")
}

/** WhatsApp with the invitation written and nobody chosen: the person picks who gets it and presses send. */
export const whatsappUrl = (text: string): string => `https://wa.me/?text=${encodeURIComponent(text)}`

/** The addresses typed in one line, and whether every one of them looks like an address. */
export function addressesOf(line: string): { list: string[]; ok: boolean } {
  const list = [...new Set(line.split(/[,;\s،؛]+/).filter(Boolean))]
  return { list, ok: list.length > 0 && list.every((a) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a)) }
}

/** The guest link inside an event's place (or notes), when there is one: the first `https://` word. */
export function guestUrlOf(location: string | null | undefined): string | null {
  const m = /https:\/\/[^\s<>"']+/.exec(location ?? "")
  return m ? m[0] : null
}

/** The notes with one bilingual line that carries the guest link, unless the notes already hold it. */
export function withGuestLine(description: string, guestUrl: string): string {
  if (description.includes(guestUrl)) return description
  const line = `${copy.guestLine.en} ${guestUrl}\n${copy.guestLine.ar} ${guestUrl}`
  const d = description.trim()
  return d ? `${d}\n\n${line}` : line
}

/** A fresh id for a new event whose meeting link is made before the event is saved. */
export const newMeetingUid = (): string => `${crypto.randomUUID()}@databayt.org`

/** An event is a meeting when its location starts with "Kun meeting" (the switch's text, or one typed by hand). */
export const isMeeting = (location: string | null | undefined): boolean => (location ?? "").trimStart().startsWith("Kun meeting")

/** `/ar/meeting/?uid=<event uid>&t=<title>`: the room is named from the event's UID by rust. */
export function meetingHref(lang: string, uid: string, title: string, fresh = false): string {
  return `/${lang}/meeting/?uid=${encodeURIComponent(uid)}&t=${encodeURIComponent(title)}${fresh ? "&new=1" : ""}`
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

/** The event uid a typed link or code names: a full link (`?uid=`, `?room=`, `?code=` or its last path word) or a bare code. Null when empty or not one word. */
export function parseJoinInput(raw: string): string | null {
  const s = raw.trim()
  if (!s) return null
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s)
      for (const k of ["uid", "room", "code"]) {
        const v = u.searchParams.get(k)?.trim()
        if (v) return v
      }
      const last = u.pathname.split("/").filter(Boolean).pop()
      const word = last ? decodeURIComponent(last).trim() : ""
      return word && !/^(meeting|join)$/i.test(word) && !GUEST_ROOM.test(word) ? word : null
    } catch {
      return null
    }
  }
  return /\s/.test(s) || GUEST_ROOM.test(s) ? null : s
}

/** The title a quick meeting gets. */
export const quickTitle = (lang: string): string => copy.kunMeeting[lang === "ar" ? "ar" : "en"]
