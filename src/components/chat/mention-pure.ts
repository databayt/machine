// chat — "@" tags in the box (`@~/machine/`, `@"~/My Files/a.pdf"`), the assets beside them, and the folders a chat may open.
// Pure: no React, no IPC (node --test src/components/chat/mention.test.ts).
import type { PathMatch } from "../files/types.ts"
import type { MediaItem } from "../media/types.ts"
import { type Attachment, fromFolder, fromPath, splitReferences } from "./attach.ts"
import { mentionCopy as M } from "./mention-config.ts"
import { normWord, type SlashEntry } from "./keywords.ts"

export type { PathMatch }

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
    while (end > at + 1 && TRAILING.has(text[end - 1]!)) end--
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

/** The "@" button: an "@" at the caret, with a space before it unless the text there already has one (or an opening bracket). */
export function insertAt(text: string, caret: number): { text: string; caret: number } {
  const prev = caret > 0 ? text[caret - 1]! : ""
  const space = prev && !/\s/.test(prev) && !OPENERS.has(prev) ? " " : ""
  const head = text.slice(0, caret) + space + "@"
  return { text: head + text.slice(caret), caret: head.length }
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

// ---- what the menu offers ----

/** A path query: it starts with "~", "/" or ".", or holds a "/". Assets never answer one. */
export const isPathQuery = (fragment: string): boolean => /^[~/.]/.test(fragment) || fragment.includes("/")

const fold = (s: string): string => s.split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean).map(normWord).join(" ")

/** The assets a word filters: id, or title in either language, folded like the skills (Arabic forms joined). A bare "@" gives the first few; at most `max`. */
export function filterAssets(items: readonly MediaItem[] | null, fragment: string, bare = 5, max = 8): MediaItem[] {
  if (!items?.length || isPathQuery(fragment)) return []
  const q = fold(fragment)
  if (!q) return items.slice(0, bare)
  const words = q.split(" ")
  return items.filter((i) => {
    const hay = fold(`${i.id} ${i.title_ar} ${i.title_en}`)
    return words.every((w) => hay.includes(w))
  }).slice(0, max)
}

export interface MentionRows {
  fragment: string
  /** Null: not answered yet. */
  files: readonly PathMatch[] | null
  /** Null or empty: the Assets group is absent. */
  assets: readonly MediaItem[] | null
  isAr: boolean
}

const entry = (e: Partial<SlashEntry> & Pick<SlashEntry, "kind" | "id" | "name" | "title" | "group">): SlashEntry => ({ hint: "", keywords: [], ...e })

/**
 * The menu's rows: the Files group (a "~/" row on a bare "@", a "This folder" row when the path ends with a slash, then what the
 * folder holds), then the Assets group. A path query gets files only.
 */
export function mentionEntries(r: MentionRows): SlashEntry[] {
  const tr = (c: { en: string; ar: string }) => (r.isAr ? c.ar : c.en)
  const out: SlashEntry[] = []
  const f = r.fragment
  if (f === "") out.push(entry({ kind: "path", id: "home", name: "~/", title: "~/", value: "~/", dir: true, complete: false, group: 4 }))
  else if (f.endsWith("/") && r.files?.length)
    out.push(entry({ kind: "path", id: `here:${f}`, name: f, title: tr(M.thisFolder), hint: f, value: f, dir: true, complete: true, group: 4 }))
  for (const m of r.files ?? []) out.push(entry({ kind: "path", id: m.path, name: m.shown, title: m.shown, value: m.shown, dir: m.dir, complete: !m.dir, group: 4 }))
  for (const a of filterAssets(r.assets, f)) {
    const title = (r.isAr ? a.title_ar || a.title_en : a.title_en || a.title_ar) || a.id
    out.push(entry({ kind: "asset", id: a.id, name: a.id, title, hint: a.kind === "video" ? tr(M.video) : tr(M.image), thumb: a.thumb || undefined, group: 5 }))
  }
  return out
}

// ---- sending ----

/** The attachments for the tags that exist: a folder or a file, cited with the absolute path. A tag that did not resolve is not here. */
export function tagAttachments(found: readonly (PathMatch | null | undefined)[]): Attachment[] {
  const out: Attachment[] = []
  for (const m of found) {
    if (!m) continue
    const a = m.dir ? fromFolder(m.path.replace(/[\\/]+$/, "") || m.path) : fromPath(m.path)
    if (!out.some((x) => x.key === a.key)) out.push(a)
  }
  return out
}

/** The folders among the attachments: what `ask` opens for the run. */
export const dirsOf = (list: readonly Attachment[]): string[] => [...new Set(list.filter((a) => a.kind === "folder").map((a) => a.ref))]

/** The chat's folders with more added; at most `cap`, the newest kept. A later turn of the same chat keeps them. */
export function mergeDirs(have: readonly string[], more: readonly string[] | null | undefined, cap = 20): string[] {
  const out = [...have]
  for (const d of more ?? []) if (d && !out.includes(d)) out.push(d)
  return out.slice(-cap)
}

/** The local paths a message cites in its References block (absolute, `~`, or a drive): what a web seat cannot open. */
export function localRefs(text: string): string[] {
  const s = splitReferences(text)
  if (!s) return []
  return s.rows
    .map((r) => r.replace(/^- /, ""))
    .map((r) => (r.includes(" — ") ? r.slice(r.indexOf(" — ") + 3).trim() : ""))
    .filter((ref) => /^(\/|~|[A-Za-z]:[\\/])/.test(ref))
}
