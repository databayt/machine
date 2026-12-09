"use client"

import { useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"
import { onReposFresh } from "@/lib/fresh"

import { repoMenu } from "../chat/actions"
import type { RepoEntry } from "../chat/types"
import { loadRepos } from "../menu/data"
import { AGENT_DIRS } from "../shell/nav"
import { useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { FolderIcon } from "./icons"
import { Tile, TileGrid } from "./tile"
import { ViewToggle } from "./view"

/**
 * `/root/`: the home folder, as Finder shows it — the native agents' dot folders first (`.claude`
 * opens kun's view of it; the others open the agents' settings), then the databayt repositories of
 * the chat's repo menu. A repo not cloned on this computer carries the download badge and opens
 * Setup's repositories stage, where it is cloned.
 */
export default function Home({ lang }: { lang: Locale }) {
  const inApp = useInMachine()
  const [repos, setRepos] = useState<readonly RepoEntry[]>([])
  const [local, setLocal] = useState<Set<string> | null>(null)

  useEffect(() => {
    if (!inApp) return
    repoMenu("")
      .then(setRepos)
      .catch(() => setRepos([]))
    loadRepos()
      .then((rows) => setLocal(new Set(rows.filter((r) => r.local).map((r) => r.name))))
      .catch(() => setLocal(null))
    return onReposFresh({}, (rows) => setLocal(new Set(rows.filter((r) => r.local).map((r) => r.name))))
  }, [inApp])

  const agentHref = (d: string) => (d === ".claude" ? `/${lang}/root/?dir=.claude` : `/${lang}/agents/`)

  return (
    <PageShell title="Root" aside={<ViewToggle lang={lang} />}>
      <TileGrid flush>
        {AGENT_DIRS.map((d) => (
          <Tile key={d} href={agentHref(d)} icon={<FolderIcon />} name={d} />
        ))}
      </TileGrid>
      {repos.length > 0 && <hr className="border-foreground/10" />}
      <TileGrid flush>
        {repos.map((r) => (
          <Tile
            key={r.name}
            href={`/${lang}/root/?dir=repos`}
            icon={<FolderIcon dimmed={local !== null && !local.has(r.name)} />}
            name={r.name}
          />
        ))}
      </TileGrid>
    </PageShell>
  )
}
