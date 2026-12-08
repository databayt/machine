// chat — "@" tags in the box (`@~/machine/`, `@"~/My Files/a.pdf"`), the assets beside them, and the folders a chat may open.
// Pure: no React, no IPC (node --test src/components/chat/mention.test.ts).
import type { PathMatch } from "../files/types.ts"
import type { MediaItem } from "../media/types.ts"
import { type Attachment, fromArchive, fromFolder, fromPath, splitReferences } from "./attach.ts"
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

/** The words the menu writes before a colon: `@repo:`, `@cdn:`, `@crm:` and the cloud drives. */
export const SCOPE_WORDS = ["repo", "cdn", "crm", "drive", "icloud", "archive"] as const
const SCOPE_BARE = new RegExp(`^(${SCOPE_WORDS.join("|")}):$`)

/** A tag that names a file or folder (Rust may resolve it). A bare prefix, and `repo:`, `cdn:` and `crm:` tags, never go to it. */
export const isFileTag = (path: string): boolean => !SCOPE_BARE.test(path) && !/^(repo|cdn|crm):/.test(path)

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

/** The same media item once: libraries read together are merged by their url. */
export function mergeByUrl(lists: readonly (readonly MediaItem[])[]): MediaItem[] {
  const seen = new Set<string>()
  const out: MediaItem[] = []
  for (const l of lists) for (const i of l) if (!seen.has(i.url)) (seen.add(i.url), out.push(i))
  return out
}

// -- the prefixes: places the menu goes on inside --

/** One place the disk reader knows (`plugin:files|sources`). */
export interface Source {
  id: string
  name: string
  kind: "disk" | "cloud"
}

export type Scope = { kind: "repo" | "cdn" | "crm"; q: string } | { kind: "cloud"; id: string; q: string }

/** The prefix a fragment starts with (`repo:`, `cdn:`, `crm:`, or a cloud drive that exists), or null. `C:\x` is not one. */
export function scopeOf(fragment: string, cloudIds: readonly string[] = []): Scope | null {
  const m = /^([A-Za-z][A-Za-z0-9-]*):([\s\S]*)$/.exec(fragment)
  if (!m) return null
  const id = m[1]!.toLowerCase()
  if (id === "repo" || id === "cdn" || id === "crm") return { kind: id, q: m[2]! }
  return cloudIds.includes(id) ? { kind: "cloud", id, q: m[2]! } : null
}

export interface Place {
  id: string
  /** What picking it writes after "@". */
  prefix: string
  title: { en: string; ar: string }
  icon: "home" | "computer" | "cloud" | "repo" | "cdn" | "crm"
  /** Other names it answers to, in both languages. */
  words: string[]
}

const CLOUD: Record<string, { en: string; ar: string; words: string[] }> = {
  drive: { en: "Google Drive", ar: "قوقل درايف", words: ["drive", "google", "gdrive", "درايف", "قوقل", "جوجل", "جوجل درايف"] },
  icloud: { en: "iCloud Drive", ar: "آي كلاود درايف", words: ["icloud", "apple", "آي كلاود", "ايكلاود"] },
  archive: { en: "Company Drive archive", ar: "أرشيف درايف الشركة", words: ["archive", "company", "hidrive", "الأرشيف", "ارشيف", "درايف الشركة"] },
}

/** The places of a bare "@": Home, This computer, each cloud drive present, Repos, CDN, CRM. Without a source list: Home and This computer. */
export function places(sources: readonly Source[] | null): Place[] {
  const out: Place[] = [
    { id: "home", prefix: "~/", title: M.home, icon: "home", words: ["home", "~", "المنزل", "الرئيسي"] },
    { id: "disk", prefix: "/", title: M.computer, icon: "computer", words: ["computer", "disk", "root", "الجهاز", "القرص", "الحاسوب", "كمبيوتر"] },
  ]
  for (const s of sources ?? []) {
    if (s.kind !== "cloud") continue
    const c = CLOUD[s.id]
    out.push({ id: s.id, prefix: `${s.id}:`, title: c ? { en: c.en, ar: c.ar } : { en: s.name, ar: s.name }, icon: "cloud", words: c?.words ?? [s.name] })
  }
  out.push(
    { id: "repo", prefix: "repo:", title: M.repos, icon: "repo", words: ["repo", "repos", "repository", "github", "git", "مستودع", "المستودعات", "ريبو"] },
    { id: "cdn", prefix: "cdn:", title: M.cdn, icon: "cdn", words: ["cdn", "media", "assets", "library", "الوسائط", "مكتبة"] },
    { id: "crm", prefix: "crm:", title: M.crm, icon: "crm", words: ["crm", "customers", "leads", "deals", "العملاء", "عملاء", "صفقات"] },
  )
  return out
}

const tokens = (s: string): string[] => fold(s).split(" ").filter(Boolean)

/** The places a typed word names (a prefix of any of their words, in either language): "google", "درايف". */
export function matchPlaces(list: readonly Place[], fragment: string): Place[] {
  const q = tokens(fragment)
  if (!q.length) return []
  return list.filter((p) => {
    const hay = tokens(`${p.title.en} ${p.title.ar} ${p.words.join(" ")}`)
    return q.every((w) => hay.some((h) => h.startsWith(w)))
  })
}

// -- repos --

/** A repo the menu can attach: what the Repos tab would pick (same key, title and address). */
export interface RepoPick {
  key: string
  title: string
  url: string
  local?: string
}

const ORG = "databayt"

/** Where a clone sits under the repos root, with the root's own separator (the Repos tab's rule). */
export const clonePath = (root: string, name: string): string => `${root}${root.includes("\\") ? "\\" : "/"}${name}`

/**
 * The company's repos, then the reference repos, as the Repos tab builds a pick. `org` null means kun was out of reach: the
 * built-in names are used. A clone's folder is set when `local` says it is on this computer and the root is known.
 */
export function buildRepoPicks(i: {
  org: readonly { name: string; url?: string }[] | null
  fallback?: readonly string[]
  refs?: readonly { repo: string; url: string }[]
  local: ReadonlySet<string> | null
  root: string | null
}): RepoPick[] {
  const names = i.org ? i.org.map((r) => ({ name: r.name, url: r.url })) : (i.fallback ?? []).map((name) => ({ name, url: "" }))
  const out: RepoPick[] = names.map((r) => ({
    key: `${ORG}/${r.name}`,
    title: `${ORG}/${r.name}`,
    url: r.url || `https://github.com/${ORG}/${r.name}`,
    ...(i.root !== null && i.local?.has(r.name) ? { local: clonePath(i.root, r.name) } : {}),
  }))
  for (const r of i.refs ?? []) out.push({ key: r.repo, title: r.repo, url: r.url })
  return out
}

/** The repos a word names, the name's start first; at most `max`. */
export function filterRepos(list: readonly RepoPick[] | null, fragment: string, max: number): RepoPick[] {
  if (!list?.length) return []
  const q = fold(fragment)
  if (!q) return list.slice(0, max)
  const words = q.split(" ")
  const nameOf = (r: RepoPick) => fold(r.key.slice(r.key.indexOf("/") + 1))
  const hits = list.filter((r) => words.every((w) => fold(r.key).includes(w)))
  const rank = (r: RepoPick) => (nameOf(r).startsWith(words[0]!) ? 0 : 1)
  return hits.map((r, n) => ({ r, n })).sort((a, b) => rank(a.r) - rank(b.r) || a.n - b.n).map((x) => x.r).slice(0, max)
}

// -- the CRM --

/** The repos and subs the CRM menu reads, together. */
export const CRM_REPOS = ["hogwarts", "mkan", "kun"] as const
export const CRM_SUBS = ["leads", "deals"] as const
export const CRM_MAX = 8
export const CRM_MIN_LETTERS = 2

/** A record the menu lists: its name, id and stage. Never a phone, an email, a note or the board's detail line. */
export interface CrmHit {
  id: string
  name: string
  stage: string
  repo: string
  sub: string
}

export type CrmRead = { state: "short" } | { state: "loading" } | { state: "ok"; rows: readonly CrmHit[] } | { state: "error"; reason: string }

/** One of the six reads: its records, or why it failed. */
export type CrmPart = { ok: true; hits: readonly CrmHit[] } | { ok: false; reason: string }

/** The reads together: a record once (by repo and id), at most `CRM_MAX`; only when every read failed is there a reason. */
export function mergeCrm(parts: readonly CrmPart[]): { rows: CrmHit[]; reason: string | null } {
  const seen = new Set<string>()
  const rows: CrmHit[] = []
  for (const p of parts) {
    if (!p.ok) continue
    for (const h of p.hits) {
      const k = `${h.repo}:${h.id}`
      if (!seen.has(k) && rows.length < CRM_MAX) (seen.add(k), rows.push(h))
    }
  }
  const failed = parts.filter((p): p is Extract<CrmPart, { ok: false }> => !p.ok)
  return { rows, reason: parts.length && failed.length === parts.length ? failed[0]!.reason : null }
}

/** A short reason from whatever a failed read threw: one line, 60 characters. */
export function shortReason(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === "string" ? e : ""
  return raw.split("\n")[0]!.replace(/\s+/g, " ").trim().slice(0, 60) || "unreadable"
}

export interface MentionRows {
  fragment: string
  /** Null: not answered yet. */
  files: readonly PathMatch[] | null
  /** Null or empty: the Assets group is absent. */
  assets: readonly MediaItem[] | null
  isAr: boolean
  /** The disk reader's sources (null: not read, or the command is missing). */
  sources?: readonly Source[] | null
  repos?: readonly RepoPick[] | null
  crm?: CrmRead | null
}

const entry = (e: Partial<SlashEntry> & Pick<SlashEntry, "kind" | "id" | "name" | "title" | "group">): SlashEntry => ({ hint: "", keywords: [], ...e })

const BARE_FILES = 6
const WORD_REPOS = 4
const SCOPE_REPOS = 10

/**
 * The menu's rows. A bare "@": the selected repo's files (six at most), then Places. A word: files, the places it names, the
 * repos it matches (four), then assets. A prefix goes on inside its place: `repo:`, `cdn:`, `crm:`, a cloud drive. A path query
 * gets files only. Notes (a reason, "type two letters") are only ever alone, so Enter still sends.
 */
export function mentionEntries(r: MentionRows): SlashEntry[] {
  const tr = (c: { en: string; ar: string }) => (r.isAr ? c.ar : c.en)
  const out: SlashEntry[] = []
  const f = r.fragment
  const list = places(r.sources ?? null)
  const cloudIds = (r.sources ?? []).filter((s) => s.kind === "cloud").map((s) => s.id)
  const scope = scopeOf(f, cloudIds)
  const note = (id: string, title: string, group: SlashEntry["group"] = 8): SlashEntry[] => [entry({ kind: "note", id, name: id, title, group })]
  const fileRows = (files: readonly PathMatch[], q: string) => {
    if (q.endsWith("/") && files.length)
      out.push(entry({ kind: "path", id: `here:${q}`, name: q, title: tr(M.thisFolder), hint: q, value: q, dir: true, complete: true, group: 4 }))
    for (const m of files) out.push(entry({ kind: "path", id: m.path, name: m.shown, title: m.shown, value: m.shown, dir: m.dir, complete: !m.dir, group: 4 }))
  }
  const placeRows = (ps: readonly Place[]) => {
    for (const p of ps) out.push(entry({ kind: "place", id: p.id, name: p.prefix, title: tr(p.title), hint: p.prefix, value: p.prefix, dir: true, complete: false, icon: p.icon, group: 6 }))
  }
  const repoRows = (rs: readonly RepoPick[]) => {
    for (const p of rs) out.push(entry({ kind: "repo", id: p.key, name: p.key, title: p.key, hint: p.local ?? "", group: 7 }))
  }
  const assetRows = (as: readonly MediaItem[]) => {
    for (const a of as) {
      const title = (r.isAr ? a.title_ar || a.title_en : a.title_en || a.title_ar) || a.id
      out.push(entry({ kind: "asset", id: a.id, name: a.id, title, hint: a.kind === "video" ? tr(M.video) : tr(M.image), thumb: a.thumb || undefined, group: 5 }))
    }
  }

  if (scope?.kind === "repo") {
    if (!r.repos) return note("loading", tr(M.reposLoading), 7)
    repoRows(filterRepos(r.repos, scope.q, SCOPE_REPOS))
    return out
  }
  if (scope?.kind === "cdn") {
    assetRows(filterAssets(r.assets, scope.q, CRM_MAX, CRM_MAX))
    return out
  }
  if (scope?.kind === "crm") {
    const c = r.crm
    if (!c) return out
    if (c.state === "short") return note("short", tr(M.crmShort))
    if (c.state === "loading") return note("loading", tr(M.crmLoading))
    if (c.state === "error") return note("error", `${tr(M.crmError)} ${c.reason}`)
    if (!c.rows.length) return note("none", tr(M.crmNone))
    for (const h of c.rows.slice(0, CRM_MAX))
      out.push(entry({ kind: "record", id: `${h.repo}:${h.sub}:${h.id}`, name: h.name, title: h.name, hint: `${h.repo} · ${h.stage}`, group: 8 }))
    return out
  }
  if (scope?.kind === "cloud") {
    fileRows(r.files ?? [], f)
    return out
  }
  if (f === "") {
    for (const m of (r.files ?? []).slice(0, BARE_FILES)) out.push(entry({ kind: "path", id: m.path, name: m.shown, title: m.shown, value: m.shown, dir: m.dir, complete: !m.dir, group: 4 }))
    placeRows(list)
    return out
  }
  fileRows(r.files ?? [], f)
  if (!isPathQuery(f)) {
    placeRows(matchPlaces(list, f))
    repoRows(filterRepos(r.repos ?? null, f, WORD_REPOS))
    assetRows(filterAssets(r.assets, f))
  }
  return out
}

// ---- sending ----

/** The attachments for the tags that exist: a folder or a file, cited with the absolute path. A tag that did not resolve is not here. */
export function tagAttachments(found: readonly (PathMatch | null | undefined)[]): Attachment[] {
  const out: Attachment[] = []
  for (const m of found) {
    if (!m) continue
    const a = m.path.startsWith("hidrive:") ? fromArchive(m.path) : m.dir ? fromFolder(m.path.replace(/[\\/]+$/, "") || m.path) : fromPath(m.path)
    if (!out.some((x) => x.key === a.key)) out.push(a)
  }
  return out
}

/** The folders among the attachments: what `ask` opens for the run. */
export const dirsOf = (list: readonly Attachment[]): string[] => [
  ...new Set(list.flatMap((a) => (a.kind === "folder" && !a.ref.startsWith("hidrive:") ? [a.ref] : a.dir ? [a.dir] : []))),
]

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
    .filter((ref) => /^(\/|~|hidrive:|[A-Za-z]:[\\/])/.test(ref))
}
