// chat — what the "@" menu looks through: assets, places, repos and CRM records, and the words that filter them.
// Pure: no React, no IPC (node --test src/components/chat/mention.test.ts).
import type { MediaItem } from "../media/types.ts"
import { mentionCopy as M } from "./mention-config.ts"
import { normWord } from "./keywords.ts"

// ---- what the menu offers ----

/** A path query: it starts with "~", "/" or ".", or holds a "/". Assets never answer one. */
export const isPathQuery = (fragment: string): boolean => /^[~/.]/.test(fragment) || fragment.includes("/")

export const fold = (s: string): string => s.split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean).map(normWord).join(" ")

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

export type Scope = { kind: "repo" | "cdn" | "crm" | "session"; q: string } | { kind: "cloud"; id: string; q: string }

/** The prefix a fragment starts with (`repo:`, `cdn:`, `crm:`, or a cloud drive that exists), or null. `C:\x` is not one. */
export function scopeOf(fragment: string, cloudIds: readonly string[] = []): Scope | null {
  const m = /^([A-Za-z][A-Za-z0-9-]*):([\s\S]*)$/.exec(fragment)
  if (!m) return null
  const id = m[1]!.toLowerCase()
  if (id === "repo" || id === "cdn" || id === "crm" || id === "session") return { kind: id, q: m[2]! }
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
