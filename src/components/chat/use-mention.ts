"use client"

// chat — what the "@" menu reads while a tag is typed: the paths the query completes to (about 80 ms after the last key,
// late answers dropped), the media library (read once, when the menu first opens), the places (sources), the repos, and the CRM.
// The CRM and a cloud drive are read only after their prefix is typed; nothing of the CRM is stored or logged.
import { useEffect, useRef, useState } from "react"

import { shared } from "@/lib/once"
import { completePaths, sources as readSources, type SourceInfo } from "../files/actions"
import { loadRepos } from "../menu/data"
import { mediaLibrary } from "../media/actions"
import type { MediaItem } from "../media/types"
import { crmList } from "../sales/actions"
import { getRoot, orgRepos } from "../repos/actions"
import { repoMenu } from "./actions"
import {
  buildRepoPicks,
  CRM_MIN_LETTERS,
  CRM_REPOS,
  CRM_SUBS,
  mergeByUrl,
  mergeCrm,
  scopeOf,
  shortReason,
  isPathQuery,
  type CrmHit,
  type CrmPart,
  type CrmRead,
  type MentionContext,
  type PathMatch,
  type RepoPick,
} from "./mention-pure"

/** The company's repos and the ones we reference, from kun; null when it is out of reach. Read once a minute at most. */
const readOrg = () => shared("chat:mention:repos", 60_000, () => orgRepos().catch(() => null))

/** Which of them are cloned here, and where. It asks git about every clone, so it is slower than the names. */
const readClones = () =>
  shared("chat:mention:clones", 60_000, async () => {
    const [local, root] = await Promise.all([loadRepos(), getRoot().catch(() => null)])
    return { local: new Set(local.filter((r) => r.local).map((r) => r.name)), root: root?.root ?? null }
  })

/** The repos, given to `show` as they are known: the app's own names at once, kun's full list, then the clones' folders. */
async function readRepoPicks(show: (picks: RepoPick[]) => void): Promise<void> {
  const org = readOrg()
  const clones = readClones().catch(() => null)
  const own = repoMenu("").then((m) => m.map((r) => r.name), () => [] as string[])
  let full = false
  void own.then((fallback) => !full && fallback.length && show(buildRepoPicks({ org: null, fallback, local: null, root: null })))
  const got = await org
  const names = { org: got?.repos ?? null, refs: got?.references ?? [], fallback: got ? [] : await own }
  full = true
  show(buildRepoPicks({ ...names, local: null, root: null }))
  const here = await clones
  if (here) show(buildRepoPicks({ ...names, ...here }))
}

/** The three libraries together, loaded once, merged by url (the CDN prefix with no repo selected). */
const readAllLibraries = (): Promise<MediaItem[]> =>
  shared("chat:mention:cdn", 60_000, async () => {
    const got = await Promise.allSettled(CRM_REPOS.map((r) => mediaLibrary(r)))
    return mergeByUrl(got.flatMap((g) => (g.status === "fulfilled" ? [g.value] : [])))
  })

/** The six reads (hogwarts, mkan, kun × leads, deals): only id, name and stage are kept. */
async function readCrm(q: string): Promise<{ rows: CrmHit[]; reason: string | null }> {
  const parts = await Promise.all(
    CRM_REPOS.flatMap((repo) =>
      CRM_SUBS.map(
        (sub): Promise<CrmPart> =>
          crmList(repo, sub, q).then(
            (l) => ({ ok: true, hits: l.records.map((r) => ({ id: r.id, name: r.name, stage: r.stage, repo, sub })) }),
            (e) => ({ ok: false, reason: shortReason(e) }),
          ),
      ),
    ),
  )
  return mergeCrm(parts)
}

export interface MentionData {
  files: PathMatch[] | null
  assets: MediaItem[] | null
  sources: SourceInfo[] | null
  repos: RepoPick[] | null
  crm: CrmRead | null
}

export function useMention(ctx: MentionContext | null, base: string | null, enabled: boolean): MentionData {
  const [files, setFiles] = useState<{ q: string; list: PathMatch[] } | null>(null)
  const [assets, setAssets] = useState<{ base: string; list: MediaItem[] } | null>(null)
  const [src, setSrc] = useState<SourceInfo[] | null>(null)
  const [repos, setRepos] = useState<RepoPick[] | null>(null)
  const [crm, setCrm] = useState<{ q: string; read: CrmRead } | null>(null)
  const loaded = useRef<string | null>(null)
  const seq = useRef(0)
  const crmSeq = useRef(0)
  const open = enabled && !!ctx
  const q = ctx?.fragment ?? ""

  // The places, the first time a menu opens (a missing command or an older app: Home and This computer only).
  useEffect(() => {
    if (!open || src) return
    void readSources().then((s) => s && setSrc(s))
  }, [open, src])

  const cloudIds = (src ?? []).filter((s) => s.kind === "cloud").map((s) => s.id)
  const scope = scopeOf(q, cloudIds)
  // A path is asked of Rust except under repo:, cdn: and crm:, which are not paths.
  const wantFiles = open && (!scope || scope.kind === "cloud")

  useEffect(() => {
    if (!wantFiles) return
    const n = ++seq.current
    const h = setTimeout(() => {
      completePaths(q, base)
        .then((list) => n === seq.current && setFiles({ q, list }))
        .catch(() => n === seq.current && setFiles({ q, list: [] }))
    }, 80)
    return () => clearTimeout(h)
  }, [wantFiles, q, base])

  // The library, the first time the menu opens for this repo (the shell caches it); the CDN prefix with no repo reads the three together.
  const wantKey = base ?? (scope?.kind === "cdn" ? "*" : null)
  useEffect(() => {
    if (!open || !wantKey || loaded.current === wantKey) return
    loaded.current = wantKey
    const read = wantKey === "*" ? readAllLibraries() : mediaLibrary(wantKey)
    read
      .then((list) => loaded.current === wantKey && setAssets({ base: wantKey, list }))
      .catch(() => loaded.current === wantKey && setAssets({ base: wantKey, list: [] }))
  }, [open, wantKey])

  // The repos: after "repo:" or a word, never on a bare "@".
  const wantRepos = open && (scope?.kind === "repo" || (!scope && q !== "" && !isPathQuery(q)))
  useEffect(() => {
    if (!wantRepos) return
    let live = true
    readRepoPicks((l) => live && setRepos(l)).catch(() => live && setRepos([]))
    return () => {
      live = false
    }
  }, [wantRepos])

  // The CRM: only after "crm:", two letters, 300 ms after the last key; a late answer is dropped; nothing is kept once the menu leaves it.
  const crmQ = open && scope?.kind === "crm" ? scope.q.trim() : null
  useEffect(() => {
    const n = ++crmSeq.current
    if (crmQ === null || [...crmQ].length < CRM_MIN_LETTERS) return setCrm(null)
    const h = setTimeout(() => {
      readCrm(crmQ).then(
        (r) => n === crmSeq.current && setCrm({ q: crmQ, read: r.reason ? { state: "error", reason: r.reason } : { state: "ok", rows: r.rows } }),
        () => n === crmSeq.current && setCrm({ q: crmQ, read: { state: "error", reason: "unreadable" } }),
      )
    }, 300)
    return () => clearTimeout(h)
  }, [crmQ])
  useEffect(() => {
    if (!open) setRepos(null)
  }, [open])

  const crmRead: CrmRead | null =
    crmQ === null ? null : [...crmQ].length < CRM_MIN_LETTERS ? { state: "short" } : crm?.q === crmQ ? crm.read : { state: "loading" }

  // A stale answer is never shown for another query, nor one repo's assets for another.
  return {
    files: open && files?.q === q ? files.list : null,
    assets: open && assets?.base === wantKey ? assets.list : null,
    sources: open ? src : null,
    repos: open ? repos : null,
    crm: crmRead,
  }
}
