"use client"

import { useEffect, useMemo, useState } from "react"

import type { Locale } from "@/components/local/config"
import type { OrgRepo, Reference } from "@/lib/contract"
import { onReposFresh } from "@/lib/fresh"

import { TileGrid } from "../catalog/tile"
import { repoMenu } from "../chat/actions"
import { loadRepos } from "../menu/data"
import { getRoot, orgRepos } from "../repos/actions"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { copy, selectedLine, tr } from "./config"
import { RepositoriesSkeleton } from "./loading"
import { usePickedRepos, type PickedRepo } from "./picked"
import { RepoRowItem, RepoTile, type RepoItem } from "./tile"
import { ViewToggle, useReposView } from "./view"

const ORG = "databayt"

/** Where a clone sits under the repos root, with the root's own separator. */
const clonePath = (root: string, name: string) => `${root}${root.includes("\\") ? "\\" : "/"}${name}`

/**
 * `/repositories/`: the databayt org (live from kun, the built-in list when kun is out of reach) and the
 * outside repos we reference. A click picks a repo as chat context (again to unpick, any number); the
 * composer carries the picks into every message until they are unpicked. Not cloned here: dimmed folder.
 */
export default function Repositories({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const [view] = useReposView()
  const { picked, toggle, clear } = usePickedRepos()
  const [org, setOrg] = useState<OrgRepo[] | null>(null)
  const [refs, setRefs] = useState<Reference[]>([])
  const [offline, setOffline] = useState(false)
  const [fallback, setFallback] = useState<string[]>([])
  const [local, setLocal] = useState<Set<string> | null>(null)
  const [root, setRoot] = useState<string | null>(null)

  useEffect(() => {
    if (!inApp) return
    orgRepos().then(
      (got) => {
        setOrg(got.repos)
        setRefs(got.references)
      },
      () => {
        setOffline(true)
        repoMenu("")
          .then((m) => setFallback(m.map((r) => r.name)))
          .catch(() => setFallback([]))
      },
    )
    loadRepos()
      .then((rows) => setLocal(new Set(rows.filter((r) => r.local).map((r) => r.name))))
      .catch(() => setLocal(null))
    getRoot()
      .then((r) => setRoot(r?.root ?? null))
      .catch(() => setRoot(null))
    return onReposFresh({}, (rows) => setLocal(new Set(rows.filter((r) => r.local).map((r) => r.name))))
  }, [inApp])

  const items = useMemo(() => {
    const dimmed = (name: string) => local !== null && !local.has(name)
    const rows: RepoItem[] = org
      ? org.map((r) => ({
          key: `${ORG}/${r.name}`,
          name: r.name,
          line: r.description ?? "",
          url: r.url || `https://github.com/${ORG}/${r.name}`,
          private: r.private,
          dimmed: dimmed(r.name),
        }))
      : fallback.map((name) => ({
          key: `${ORG}/${name}`,
          name,
          line: "",
          url: `https://github.com/${ORG}/${name}`,
          private: false,
          dimmed: dimmed(name),
        }))
    const references: RepoItem[] = refs.map((r) => {
      const [owner = "", name = r.repo] = r.repo.split("/")
      return { key: r.repo, owner: `${owner}/`, name, line: t(r.note), url: r.url, private: false, dimmed: false }
    })
    return { rows, references }
  }, [org, fallback, refs, local, t])

  if (inApp === false) return <OpenInMachine lang={lang} />
  // Until the first answer (the org list, or the offline fallback) there is nothing to draw but its outline.
  const first = inApp === null || (org === null && !offline)

  const on = (key: string) => picked.some((p) => p.key === key)
  const pick = (i: RepoItem) => {
    const name = i.key.startsWith(`${ORG}/`) ? i.key.slice(ORG.length + 1) : null
    const cloned = name !== null && root !== null && local?.has(name)
    const p: PickedRepo = { key: i.key, title: i.key, url: i.url, ...(cloned ? { local: clonePath(root, name) } : {}) }
    toggle(p)
  }

  const section = (title: string, list: RepoItem[]) => (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-muted-foreground text-xs font-medium">{title}</h2>
      {view === "grid" ? (
        <TileGrid flush>
          {list.map((i) => (
            <RepoTile key={i.key} item={i} on={on(i.key)} onToggle={() => pick(i)} />
          ))}
        </TileGrid>
      ) : (
        <ul className="flex flex-col">
          {list.map((i) => (
            <RepoRowItem key={i.key} item={i} on={on(i.key)} onToggle={() => pick(i)} privateLabel={t(copy.private)} />
          ))}
        </ul>
      )}
    </section>
  )

  return (
    <PageShell title={t(copy.title)} aside={<ViewToggle lang={lang} />}>
      {picked.length > 0 && (
        <p className="text-muted-foreground text-xs">
          {selectedLine(isAr, picked.length)} ·{" "}
          <button type="button" onClick={clear} className="underline-offset-2 hover:underline">
            {t(copy.clear)}
          </button>
        </p>
      )}
      {first && <RepositoriesSkeleton view={view} />}
      {items.rows.length > 0 && section(t(copy.databayt), items.rows)}
      {items.rows.length > 0 && items.references.length > 0 && <hr className="border-foreground/10" />}
      {items.references.length > 0 && section(t(copy.references), items.references)}
      {offline && <p className="text-muted-foreground text-xs">{t(copy.offline)}</p>}
    </PageShell>
  )
}
