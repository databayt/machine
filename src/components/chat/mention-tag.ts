// chat — "@" tags in the box (`@~/machine/`, `@"~/My Files/a.pdf"`): finding the tag at the caret, reading every tag in a text,
// and writing one in. Pure: no React, no IPC (node --test src/components/chat/mention.test.ts).

// ---- finding the tag ----

/** A tag may start after the start of the text, whitespace, an opening bracket or a quote: never inside a word (an address, `a@b`). */
const OPENERS = new Set(["(", "[", "{", '"', "'", "«", "“", "‘", "<"])
const startsTag = (text: string, at: number): boolean => at === 0 || /\s/.test(text[at - 1]!) || OPENERS.has(text[at - 1]!)

export interface MentionContext {
  /** Where the "@" is. */
  start: number
  /** What follows it up to the caret, without the opening quote. */
  fragment: string
  /** Written as @"…": spaces belong to the path. */
  quoted: boolean
}

/** The "@…" being typed at the caret, or null. Inside an open quote the path may hold spaces. */
export function mentionContext(text: string, caret: number): MentionContext | null {
  const at = text.lastIndexOf("@", caret - 1)
  if (at < 0 || !startsTag(text, at)) return null
  const seg = text.slice(at + 1, caret)
  if (seg.startsWith('"')) {
    const rest = seg.slice(1)
    return rest.includes('"') || rest.includes("\n") ? null : { start: at, fragment: rest, quoted: true }
  }
  return /\s/.test(seg) ? null : { start: at, fragment: seg, quoted: false }
}

/** The words the menu writes before a colon: `@repo:`, `@cdn:`, `@crm:` and the cloud drives. */
export const SCOPE_WORDS = ["repo", "cdn", "crm", "session", "drive", "icloud", "archive"] as const
const SCOPE_BARE = new RegExp(`^(${SCOPE_WORDS.join("|")}):$`)

/** A tag that names a file or folder (Rust may resolve it). A bare prefix, and `repo:`, `cdn:`, `crm:` and `session:` tags, never go to it. */
export const isFileTag = (path: string): boolean => !SCOPE_BARE.test(path) && !/^(repo|cdn|crm|session):/.test(path)

/** Punctuation that ends a sentence, not a path. */
const TRAILING = new Set([".", ",", ";", ":", "!", "?", ")", "،", "؛", "؟", '"', "'", "”", "’", "»"])

export interface Tag {
  /** As written, from "@" to the end. */
  raw: string
  /** The path, without the "@" or the quotes. */
  path: string
  start: number
  /** Exclusive; trailing punctuation is left out. */
  end: number
}

/** Every tag in the text, with offsets. Trailing sentence punctuation stays outside; a lone "@" and an address are not tags. */
export function parseTags(text: string): Tag[] {
  const out: Tag[] = []
  let from = 0
  for (;;) {
    const at = text.indexOf("@", from)
    if (at < 0) break
    from = at + 1
    if (!startsTag(text, at)) continue
    if (text[at + 1] === '"') {
      const close = text.indexOf('"', at + 2)
      const nl = text.indexOf("\n", at + 2)
      if (close > at + 2 && (nl < 0 || close < nl)) {
        out.push({ raw: text.slice(at, close + 1), path: text.slice(at + 2, close), start: at, end: close + 1 })
        from = close + 1
      }
      continue
    }
    let end = at + 1
    while (end < text.length && !/\s/.test(text[end]!)) end++
    // "@crm:" and its kin end with their colon: it is the prefix, not the end of a sentence.
    if (!SCOPE_BARE.test(text.slice(at + 1, end))) while (end > at + 1 && TRAILING.has(text[end - 1]!)) end--
    if (end > at + 1) {
      out.push({ raw: text.slice(at, end), path: text.slice(at + 1, end), start: at, end })
      from = end
    }
  }
  return out
}

/** The text with every tag blanked by spaces (same length, same offsets): what the readers of the words (skills, terms, probes) look at. */
export function maskTags(text: string): string {
  if (!text.includes("@")) return text
  let out = text
  for (const t of parseTags(text)) out = out.slice(0, t.start) + " ".repeat(t.end - t.start) + out.slice(t.end)
  // A tag still being typed inside an open quote (`@"crm:Ahmed Al`) is blanked to the end of its line too.
  const open = /@"[^"\n]*(?=\n|$)/g
  for (const m of text.matchAll(open)) {
    if (!startsTag(text, m.index)) continue
    out = out.slice(0, m.index) + " ".repeat(m[0].length) + out.slice(m.index + m[0].length)
  }
  return out
}

/**
 * The tags replaced by placeholders for a rewrite (refine), and the way back. A placeholder the rewrite dropped puts its tag
 * back at the end, so a tag is never lost.
 */
export function protectTags(text: string): { text: string; restore: (out: string) => string } {
  const tags = parseTags(text)
  if (!tags.length) return { text, restore: (o) => o }
  let masked = text
  for (let i = tags.length - 1; i >= 0; i--) masked = masked.slice(0, tags[i]!.start) + `⟦${i}⟧` + masked.slice(tags[i]!.end)
  return {
    text: masked,
    restore: (out) => {
      let r = out
      const lost: string[] = []
      tags.forEach((t, i) => {
        if (r.includes(`⟦${i}⟧`)) r = r.split(`⟦${i}⟧`).join(t.raw)
        else lost.push(t.raw)
      })
      return lost.length ? `${r.trimEnd()} ${lost.join(" ")}` : r
    },
  }
}

// ---- writing the tag ----

/**
 * Replaces the "@…" being typed with `value` (a path as shown). A folder (`done` false) is written with its ending slash and
 * the caret stays inside it, so the menu goes on; `done` closes the tag (the quote, if any) and adds a space unless one follows.
 * A path with spaces is written @"…".
 */
export function insertTag(text: string, ctx: MentionContext, caret: number, value: string, done: boolean): { text: string; caret: number } {
  const quote = /\s/.test(value)
  let after = text.slice(caret)
  // The quote the person had already closed after the caret is replaced with ours.
  if (ctx.quoted && after.startsWith('"')) after = after.slice(1)
  let tag = `@${quote ? '"' : ""}${value}${quote && done ? '"' : ""}`
  if (done && !/^\s/.test(after)) tag += " "
  const head = text.slice(0, ctx.start) + tag
  const pos = done && /^\s/.test(after) ? head.length + 1 : head.length
  return { text: head + after, caret: pos }
}

/** Removes the typed "@word" (an asset was picked): no double space is left where it stood. */
export function removeMention(text: string, ctx: MentionContext, caret: number): { text: string; caret: number } {
  let before = text.slice(0, ctx.start)
  let after = text.slice(caret)
  if (ctx.quoted && after.startsWith('"')) after = after.slice(1)
  if (/\s$/.test(before) && /^\s/.test(after)) after = after.replace(/^[ \t]+/, "")
  else if (before === "" || /\n$/.test(before)) after = after.replace(/^[ \t]+/, "")
  if (after === "") before = before.replace(/[ \t]+$/, "")
  return { text: before + after, caret: before.length }
}
