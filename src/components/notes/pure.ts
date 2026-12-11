// notes — pure helpers (no React, no Tauri): node --test src/components/notes/pure.test.ts
import { copy, type Text } from "./config.ts"
import type { NoteFile } from "./types.ts"

/** `/ar/notes/` or `/ar/notes/?f=<path>`; the path is the note's relative path, as rust names it. */
export function notesHref(lang: string, path?: string | null): string {
  return `/${lang}/notes/${path ? `?f=${encodeURIComponent(path)}` : ""}`
}

/**
 * Splits a leading `---\n…\n---\n` block off a note, as rust does: `head` is that block verbatim (so a
 * save writes it back untouched), `body` is the rest. Without a closed block the head is empty.
 */
export function splitNote(text: string): { head: string; body: string } {
  const bom = text.startsWith("﻿") ? "﻿" : ""
  const src = bom ? text.slice(1) : text
  let offset = 0
  let first = true
  for (const line of src.split(/(?<=\n)/)) {
    offset += line.length
    const t = line.trimEnd()
    if (first) {
      if (t !== "---") return { head: "", body: text }
      first = false
      continue
    }
    if (t === "---") return { head: bom + src.slice(0, offset), body: src.slice(offset) }
  }
  return { head: "", body: text }
}

/** What a save writes: the front matter exactly as it was, then the edited body. */
export const joinNote = (head: string, body: string): string => head + body

/** Newest first; a tie keeps the path order so the list does not shuffle. */
export function sortNotes(list: readonly NoteFile[]): NoteFile[] {
  return [...list].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : a.path.localeCompare(b.path)))
}

/** The title a tile or the sidebar shows. */
export const noteLabel = (n: Pick<NoteFile, "title" | "path">, lang: string): string => n.title.trim() || copy.untitled[lang === "ar" ? "ar" : "en"]

/** "Dec 2" or "٢ ديسمبر"-style short date; empty when the text is not a date. */
export function noteDate(iso: string | null | undefined, lang: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn" : "en", { month: "short", day: "numeric", year: "numeric" }).format(d)
}

const locale = (lang: string, en: string): string => (lang === "ar" ? "ar-u-nu-latn" : en)

/** "07/11/2026": day, month, year in the reader's language; empty when the text is not a date. */
export function shortDate(iso: string | null | undefined, lang: string): string {
  const d = iso ? new Date(iso) : null
  if (!d || Number.isNaN(d.getTime())) return ""
  return new Intl.DateTimeFormat(locale(lang, "en-GB"), { day: "2-digit", month: "2-digit", year: "numeric" }).format(d)
}

/** "7 November 2026 at 7:10 AM" (Arabic: its long date and short time); empty when not a date. */
export function stampDate(iso: string | null | undefined, lang: string): string {
  const d = iso ? new Date(iso) : null
  if (!d || Number.isNaN(d.getTime())) return ""
  if (lang === "ar") return new Intl.DateTimeFormat(locale(lang, ""), { dateStyle: "long", timeStyle: "short" }).format(d)
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(d)
  const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(d)
  return `${day} at ${time}`
}

/** The folder a note sits in: its path without the file name; "" at the root. */
export function noteFolder(path: string): string {
  const i = path.lastIndexOf("/")
  return i < 0 ? "" : path.slice(0, i)
}

/** The count line under the title: "12 notes", "1 note", "No notes". */
export function countText(n: number, lang: string): string {
  const ar = lang === "ar"
  const pick = (t: Text) => (ar ? t.ar : t.en)
  if (n <= 0) return pick(copy.noNotes)
  if (n === 1) return pick(copy.noteOne)
  if (ar && n === 2) return pick(copy.noteTwo)
  const word = ar ? (n <= 10 ? copy.noteFew.ar : copy.noteMany.ar) : copy.noteFew.en
  return `${n} ${word}`
}

export interface NoteGroup {
  id: string
  label: string
  notes: NoteFile[]
}

const startOfDay = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/**
 * Apple Notes' periods, newest first: Today, Yesterday, Previous 7 Days, Previous 30 Days, then a month
 * (this year), then a year. `notes` is taken in the order given; each group keeps it. A note dated in the
 * future counts as today; one with no readable date goes last under "".
 */
export function groupNotes(notes: readonly NoteFile[], now: Date, lang: string): NoteGroup[] {
  const ar = lang === "ar" ? "ar" : "en"
  const out: NoteGroup[] = []
  const put = (id: string, label: string, n: NoteFile) => {
    const last = out[out.length - 1]
    if (last && last.id === id) last.notes.push(n)
    else out.push({ id, label, notes: [n] })
  }
  const today = startOfDay(now)
  for (const n of notes) {
    const d = new Date(n.updatedAt)
    if (Number.isNaN(d.getTime())) {
      put("?", "", n)
      continue
    }
    const days = Math.round((today - startOfDay(d)) / 86_400_000)
    if (days <= 0) put("today", copy.today[ar], n)
    else if (days === 1) put("yesterday", copy.yesterday[ar], n)
    else if (days <= 7) put("prev7", copy.prev7[ar], n)
    else if (days <= 30) put("prev30", copy.prev30[ar], n)
    else if (d.getFullYear() === now.getFullYear()) {
      put(`m${d.getMonth()}`, new Intl.DateTimeFormat(locale(lang, "en"), { month: "long" }).format(d), n)
    } else put(`y${d.getFullYear()}`, new Intl.DateTimeFormat(locale(lang, "en"), { year: "numeric" }).format(d), n)
  }
  return out
}

/** The words for an error from rust: its text when it sent one, else the general line. */
export function errorText(err: unknown): Text {
  const s = typeof err === "string" ? err : err instanceof Error ? err.message : ""
  return s ? { en: s, ar: s } : copy.failed
}
