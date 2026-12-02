// contacts — the pure parts: the token under the caret in a comma-separated address line, and the
// words for an error. No DOM, no IPC, so `node --test` runs them.
import { copy, type ErrorCode, type Text } from "./config.ts"

/**
 * What separates addresses: the same characters `splitAddresses` in mail/pure.ts splits on (commas,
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
