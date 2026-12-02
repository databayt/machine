// voice — pure text shaping for spoken replies. No IO: the test runs under node.

export const SPEAK_MAX_CHARS = 300
export const SPEAK_MAX_SENTENCES = 2

/** Drops what a voice should not read: code, links, URLs, markdown marks. */
export function cleanForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, " ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/[*_~|#>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** The first `n` sentences (ends: . ! ? ؟ ۔ … followed by a space or the end), and ≤ `max` chars. */
export function firstSentences(text: string, n = SPEAK_MAX_SENTENCES, max = SPEAK_MAX_CHARS): string {
  const parts = text.match(/[^.!?؟۔…]+(?:[.!?؟۔…]+(?=\s|$)|[.!?؟۔…](?!\s)[^.!?؟۔…]*)*|[.!?؟۔…]+/g) ?? []
  let out = ""
  let count = 0
  for (const raw of parts) {
    const s = raw.trim()
    if (!s) continue
    const next = out ? `${out} ${s}` : s
    if (next.length > max) {
      if (!out) out = cutAtWord(s, max)
      break
    }
    out = next
    if (++count >= n) break
  }
  return out
}

function cutAtWord(s: string, max: number): string {
  if (s.length <= max) return s
  const cut = s.slice(0, max)
  const at = cut.lastIndexOf(" ")
  return (at > max / 2 ? cut.slice(0, at) : cut).trim()
}

/** What actually gets spoken for a reply; empty when nothing readable is left. */
export function spokenText(text: string): string {
  return firstSentences(cleanForSpeech(text))
}
