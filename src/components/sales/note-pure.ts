// sales — what Return does in the note editor, as iPhone Notes does it in a list: a "- " or "• " line starts the next one with
// the same mark, a numbered one with the next number, and Return on a mark with no words takes the mark away.

/** `from`..`to` is replaced by `insert`; null leaves Return as it is. */
export type Edit = { from: number; to: number; insert: string } | null

const MARK = /^(\s*)(?:([-•*])|(\d+)([.)]))[ \t]+/

export function onReturn(text: string, start: number, end: number): Edit {
  if (start !== end) return null
  const from = text.lastIndexOf("\n", start - 1) + 1
  const line = text.slice(from, start)
  const m = MARK.exec(line)
  if (!m) return null
  if (line.length === m[0].length) return { from, to: start, insert: "" }
  const next = m[2] ?? `${Number(m[3]) + 1}${m[4]}`
  return { from: start, to: start, insert: `\n${m[1]}${next} ` }
}

/** The note's lines: one block each, so a blank line is a block of its own. Joined back with `toText`, untouched words come out byte for byte. */
export const toLines = (text: string): string[] => text.replace(/\r\n?/g, "\n").split("\n")
export const toText = (lines: readonly string[]): string => lines.join("\n")

export type Dir = "rtl" | "ltr"

const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/
const LTR = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/

/** The words a line is read by: a `{school}` blank and a link are not words in any language. */
const WORDS = /\{[a-z_]+\}|https?:\/\/\S+/gi

/** The direction each line is drawn in: the first strong letter of its own words. A line with none (empty, a dash, a number) goes
 * the way the line above goes, and the lines before the first strong one go the way the whole note does. */
export function lineDirs(lines: readonly string[]): Dir[] {
  const own = lines.map((line): Dir | null => {
    for (const ch of line.replace(WORDS, "")) {
      if (RTL.test(ch)) return "rtl"
      if (LTR.test(ch)) return "ltr"
    }
    return null
  })
  const first = own.find((d) => d) ?? "ltr"
  let before: Dir = first
  return own.map((d) => (before = d ?? before))
}
