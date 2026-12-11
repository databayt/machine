// chat — the "@" menu's rows: Places, files, repos, assets and CRM records for the word after the "@".
// Pure: no React, no IPC (node --test src/components/chat/mention.test.ts).
import type { PathMatch } from "../files/types.ts"
import type { MediaItem } from "../media/types.ts"
import type { SlashEntry } from "./keywords.ts"
import { mentionCopy as M } from "./mention-config.ts"
import { modelRows, type ModelMention } from "./model-mention-pure.ts"
import { filterSessions, sessionRows, type Peer } from "./session-mention-pure.ts"
import { CRM_MAX, type CrmRead, type Place, type RepoPick, type Source, filterAssets, filterRepos, isPathQuery, matchPlaces, places, scopeOf } from "./mention-rank.ts"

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
  /** The models the picker lists (the Models group); null or empty: the group is absent. */
  models?: readonly ModelMention[] | null
  /** The other sessions (the Sessions group); null: the command is missing or not answered, the group is absent. */
  sessions?: readonly Peer[] | null
  /** This chat's own session, left out of the list. */
  ownSession?: string | null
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
  if (scope?.kind === "session") {
    out.push(...sessionRows(filterSessions(r.sessions, scope.q, r.ownSession ?? null, 8, 10), r.isAr))
    return out
  }
  if (scope?.kind === "cloud") {
    fileRows(r.files ?? [], f)
    return out
  }
  if (f === "") {
    for (const m of (r.files ?? []).slice(0, BARE_FILES)) out.push(entry({ kind: "path", id: m.path, name: m.shown, title: m.shown, value: m.shown, dir: m.dir, complete: !m.dir, group: 4 }))
    placeRows(list)
    out.push(...modelRows(r.models, "", r.isAr))
    out.push(...sessionRows(filterSessions(r.sessions, "", r.ownSession ?? null), r.isAr))
    return out
  }
  fileRows(r.files ?? [], f)
  if (!isPathQuery(f)) {
    placeRows(matchPlaces(list, f))
    out.push(...modelRows(r.models, f, r.isAr))
    out.push(...sessionRows(filterSessions(r.sessions, f, r.ownSession ?? null), r.isAr))
    repoRows(filterRepos(r.repos ?? null, f, WORD_REPOS))
    assetRows(filterAssets(r.assets, f))
  }
  return out
}
