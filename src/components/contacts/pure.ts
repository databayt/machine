// contacts — the pure parts: the token under the caret in a comma-separated address line, and the
// words for an error. No DOM, no IPC, so `node --test` runs them.
import { copy, type ErrorCode, type Text } from "./config.ts"
import type { Contact } from "./types.ts"

/**
 * What separates addresses: the same characters `splitAddresses` in messages/pure.ts splits on (commas,
 * semicolons, whitespace, and the Arabic comma and semicolon). A suggestion is therefore a bare
 * address: a `Name <addr>` would be cut at its space.
 */
const SEP = /[,;\s،؛]/

/** The address being typed: the run of non-separator characters the caret is in or just after. */
export interface Token {
  /** Where it starts, and where it ends (exclusive), in the line. */
  start: number
  end: number
  text: string
}

/** The token at `caret` (a position in `line`), or an empty one at the caret when it sits between separators. */
export function tokenAt(line: string, caret: number): Token {
  const at = Math.max(0, Math.min(caret, line.length))
  let start = at
  while (start > 0 && !SEP.test(line[start - 1]!)) start--
  let end = at
  while (end < line.length && !SEP.test(line[end]!)) end++
  return { start, end, text: line.slice(start, end) }
}

/**
 * The line with the token at `caret` replaced by `addr`, and where the caret goes. When nothing
 * follows the token a `, ` is added so the next address can be typed straight away.
 */
export function replaceToken(line: string, caret: number, addr: string): { line: string; caret: number } {
  const t = tokenAt(line, caret)
  const before = line.slice(0, t.start)
  const after = line.slice(t.end)
  const tail = after.trim() === "" ? ", " : ""
  const next = `${before}${addr}${tail}${tail ? "" : after}`
  return { line: next, caret: before.length + addr.length + tail.length }
}

/** Whether `addr` is already one of the addresses in `line` (a suggestion for it is noise). */
export function alreadyListed(line: string, addr: string): boolean {
  const want = addr.toLowerCase()
  return line
    .split(/[,;\s،؛]+/)
    .filter(Boolean)
    .some((a) => a.toLowerCase() === want)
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

/** The next index in a list of `count` rows after an arrow key; wraps. `-1` is "none chosen yet". */
export function stepIndex(current: number, count: number, dir: 1 | -1): number {
  if (count <= 0) return -1
  if (current < 0) return dir === 1 ? 0 : count - 1
  return (current + dir + count) % count
}

/** Lowercase, accents and Arabic diacritics folded away, so a filter ignores them. */
function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g, "")
    .toLowerCase()
}

/** The contacts whose name, any email or organisation contains `q` (case- and accent-insensitive). An empty `q` keeps all. */
export function filterContacts(list: Contact[], q: string): Contact[] {
  const needle = fold(q.trim())
  if (!needle) return list
  return list.filter((c) => fold([c.name, ...c.emails, c.org ?? ""].join("\n")).includes(needle))
}

/** A copy of `list` ordered by name in the language's own collation; an empty name sorts last, by its first email. */
export function sortContacts(list: Contact[], lang: string): Contact[] {
  const key = (c: Contact) => c.name.trim() || c.emails[0] || ""
  const collator = new Intl.Collator(lang === "ar" ? "ar" : "en", { sensitivity: "base", numeric: true })
  return [...list].sort((a, b) => {
    const an = a.name.trim() === ""
    const bn = b.name.trim() === ""
    if (an !== bn) return an ? 1 : -1
    return collator.compare(key(a), key(b))
  })
}
