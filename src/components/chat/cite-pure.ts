// chat — Cite: text selected in an assistant reply becomes a quote chip in the composer, sent as `> quoted text` with an optional
// one-line note. Pure (node --test src/components/chat/recall.test.ts).

export interface Cite {
  quote: string
  /** One line the person added; "" when none. */
  comment: string
}

/** The most of a reply one quote carries. */
export const CITE_MAX = 1500

/** The selection as a quote: lines trimmed, blank runs folded, capped; "" when nothing is left. */
export function tidyQuote(selected: string): string {
  const lines = selected
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
  const out: string[] = []
  for (const l of lines) {
    if (l === "" && (out.length === 0 || out[out.length - 1] === "")) continue
    out.push(l)
  }
  while (out[out.length - 1] === "") out.pop()
  const text = out.join("\n")
  return text.length > CITE_MAX ? `${text.slice(0, CITE_MAX).trimEnd()}…` : text
}

/** The note as one line. */
export const tidyComment = (c: string): string => c.replace(/\s+/g, " ").trim().slice(0, 200)

/** The marker of the note line under the quote: `strip` reads it back. */
const NOTE = "↳ "

/**
 * The message as sent: the quote as `> ` lines, the note under it (`↳ note`), a blank line, then the person's words. No cite, or an
 * empty one: the words alone.
 */
export function withCite(text: string, cite: Cite | null | undefined): string {
  const quote = tidyQuote(cite?.quote ?? "")
  if (!quote) return text
  const lines = quote.split("\n").map((l) => (l ? `> ${l}` : ">"))
  const note = tidyComment(cite?.comment ?? "")
  if (note) lines.push(`${NOTE}${note}`)
  return `${lines.join("\n")}\n\n${text}`
}

/** `withCite` undone: the person's words without the quote block a sent message started with (a recalled prompt is the words only). */
export function stripCite(text: string): string {
  const m = /^(?:>[^\n]*\n)+(?:↳ [^\n]*\n)?\n/.exec(text)
  return m ? text.slice(m[0].length) : text
}
