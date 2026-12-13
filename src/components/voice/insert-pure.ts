// The dictated text goes in at the caret, and a later cleanup may swap it only while the person has not touched it.
// Pure: no React, no DOM.

export interface Inserted {
  text: string
  /** Where the caret goes: just after the inserted words (and the space that joins them to what follows). */
  caret: number
  /** The inserted words in `text`, [start, end), without the joining spaces. */
  range: [number, number]
}

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, Number.isFinite(n) ? n : max))
/** What reads as part of the word before it: no space is put in front of these. */
const CLOSER = /^[.,;:!?)\]}،؛؟]/

/** Put `piece` over [start, end) of `text` with single spaces at the seams: none at the start, never doubled. */
export function insertAt(text: string, start: number, end: number, piece: string): Inserted {
  const s = clamp(start, text.length)
  const e = clamp(Math.max(end, s), text.length)
  const words = piece.trim()
  const before = text.slice(0, s)
  const after = text.slice(e)
  if (!words) return { text, caret: s, range: [s, s] }
  const lead = before && !/\s$/.test(before) ? " " : ""
  const tail = after && !/^\s/.test(after) && !CLOSER.test(after) ? " " : ""
  const from = before.length + lead.length
  const to = from + words.length
  return { text: before + lead + words + tail + after, caret: to + tail.length, range: [from, to] }
}

/**
 * Swap `inserted` (at `range`) for `cleaned`, only when the box still holds exactly `inserted` there; else null.
 * `caret` (the caret now) is shifted to stay on the same character.
 */
export function replaceIfUnchanged(text: string, range: [number, number], inserted: string, cleaned: string, caret = text.length): Inserted | null {
  const [a, b] = range
  const words = cleaned.trim()
  if (!words || words === inserted || text.slice(a, b) !== inserted) return null
  const next = text.slice(0, a) + words + text.slice(b)
  const end = a + words.length
  const shifted = caret >= b ? caret + (words.length - inserted.length) : caret > a ? end : caret
  return { text: next, caret: shifted, range: [a, end] }
}
