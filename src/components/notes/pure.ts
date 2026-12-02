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

/** The words for an error from rust: its text when it sent one, else the general line. */
export function errorText(err: unknown): Text {
  const s = typeof err === "string" ? err : err instanceof Error ? err.message : ""
  return s ? { en: s, ar: s } : copy.failed
}
