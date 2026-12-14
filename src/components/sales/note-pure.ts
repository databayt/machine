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
