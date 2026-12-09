"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { onReposFresh } from "@/lib/fresh"

import { repoMenu } from "../chat/actions"
import { Browser, type BrowserActions, type Pick } from "../files/browser"
import { reveal } from "../files/actions"
import { copy as filesCopy } from "../files/config"
import { cloneRepo, failureOf, listRepos, openRemote, pullRepo, removeRepo, type RepoRow } from "../repos/actions"
import { copy as repoCopy, lossesText } from "../repos/config"
import { useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { copy, kindLine, tr } from "./config"
import { itemHref } from "./href"
import { Controls } from "./item"
import type { TreeState } from "./use-tree"
import { ViewToggle } from "./view"

const pill = "rounded-full"

/**
 * `/root/`: the Finder column view over `~/.claude` and the repos folder. The two roots are the
 * first column; `?dir=.claude` or `?dir=repos` opens one. What the catalog and the repos feature do
 * stays here as context actions: a kun skill, agent, rule, hook or pack gets its switch, Install and
 * Uninstall; a repo gets Clone, Pull, Open on GitHub and Remove.
 */
export default function Finder({ lang, initialRoot, state }: { lang: Locale; initialRoot?: string; state: TreeState }) {
  const isAr = lang === "ar"
  const inApp = useInMachine()
  const [rows, setRows] = useState<RepoRow[]>([])
  const [menu, setMenu] = useState<string[]>([])

  const loadRows = useCallback(() => {
    listRepos()
      .then(setRows)
      .catch(() => setRows([]))
  }, [])

  useEffect(() => {
    if (!inApp) return
    loadRows()
    repoMenu("")
      .then((r) => setMenu(r.map((x) => x.name)))
      .catch(() => setMenu([]))
    return onReposFresh({}, setRows)
  }, [inApp, loadRows])

  const actions = (pick: Pick, api: BrowserActions): React.ReactNode => {
    const reveals = pick.depth > 0 && !pick.ghost && (
      <Button key="reveal" variant="outline" size="sm" className={`${pill} w-fit`} onClick={() => void reveal(pick.path).catch(() => {})}>
        {tr(isAr)(filesCopy.reveal)}
      </Button>
    )
    if (pick.rootName === "repos" && pick.depth === 1 && pick.isDir) {
      return (
        <>
          <RepoActions
            name={pick.name}
            ghost={pick.ghost}
            row={rows.find((r) => r.name === pick.name)}
            isAr={isAr}
            onChanged={() => {
              api.reload()
              loadRows()
            }}
          />
          {reveals}
        </>
      )
    }
    if (pick.rootName === ".claude" && pick.depth === 2) {
      const top = pick.rel.split("/")[0]
      const stem = pick.name.replace(/\.[^.]+$/, "")
      const entry = state.entries?.find((e) => e.dir === top && (e.name === pick.name || e.name === stem))
      if (entry) {
        return (
          <>
            <p className="text-muted-foreground text-xs">{kindLine(isAr, entry.dir, entry.owner)}</p>
            <Controls
              entry={entry}
              isAr={isAr}
              pack={entry.dir === "departments"}
              personal={entry.state === "personal"}
              working={state.busy === entry.id}
              run={(id, job) => state.run(id, job).then(() => api.reload())}
            />
            {state.actionError && <p className="text-destructive text-xs">{state.actionError}</p>}
            <Link href={itemHref(lang, entry)} className="text-muted-foreground w-fit text-xs underline underline-offset-2">
              {tr(isAr)(copy.description)}
            </Link>
            {reveals}
          </>
        )
      }
    }
    return reveals || null
  }

  // Repos has no tile view, so its Finder carries no toggle.
  return (
    <PageShell title="Root" className="max-w-none" aside={initialRoot !== "repos" ? <ViewToggle lang={lang} /> : undefined}>
      <Browser lang={lang} initialRoot={initialRoot} ghosts={{ repos: menu }} actions={actions} />
    </PageShell>
  )
}

/** Clone, Pull, Open on GitHub and Remove for one repo; Remove asks first and names what it would lose. */
function RepoActions({
  name,
  ghost,
  row,
  isAr,
  onChanged,
}: {
  name: string
  ghost: boolean
  row: RepoRow | undefined
  isAr: boolean
  onChanged: () => void
}) {
  const t = tr(isAr)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [losses, setLosses] = useState<string[]>([])
  const [confirming, setConfirming] = useState(false)

  const run = async (job: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    setLosses([])
    try {
      await job()
    } catch (e) {
      const f = failureOf(e)
      setError(f.message)
      setLosses(lossesText(f.losses, isAr))
    }
    setProgress(null)
    setBusy(false)
    setConfirming(false)
    onChanged()
  }
  const on = (e: { message: string | null }) => setProgress(e.message)

  return (
    <>
      {row && (
        <p className="text-muted-foreground text-xs">
          {row.branch}
          {row.behind > 0 && ` ↓${row.behind}`}
          {row.ahead > 0 && ` ↑${row.ahead}`} · {t(row.dirty ? repoCopy.dirty : repoCopy.clean)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {ghost ? (
          <Button size="sm" className={pill} disabled={busy} onClick={() => void run(() => cloneRepo(name, undefined, on))}>
            {busy ? t(repoCopy.working) : t(repoCopy.clone)}
          </Button>
        ) : confirming ? (
          <>
            <span className="text-sm">{t(repoCopy.confirmRemove)}</span>
            <Button variant="destructive" size="sm" className={pill} disabled={busy} onClick={() => void run(() => removeRepo(name))}>
              {t(repoCopy.yes)}
            </Button>
            <Button variant="outline" size="sm" className={pill} onClick={() => setConfirming(false)}>
              {t(repoCopy.cancel)}
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" className={pill} disabled={busy} onClick={() => void run(() => pullRepo(name, on))}>
              {busy ? t(repoCopy.working) : t(repoCopy.pull)}
            </Button>
            <Button variant="outline" size="sm" className={pill} disabled={busy} onClick={() => setConfirming(true)}>
              {t(repoCopy.remove)}
            </Button>
          </>
        )}
        <Button variant="outline" size="sm" className={pill} onClick={() => void openRemote(name)}>
          {t(repoCopy.open)}
        </Button>
      </div>
      {ghost && <p className="text-muted-foreground text-xs">{t(repoCopy.notCloned)}</p>}
      {progress && <p dir="ltr" className="text-muted-foreground truncate text-start text-xs">{progress}</p>}
      {error && <p className="text-destructive text-xs">{error}</p>}
      {losses.length > 0 && (
        <ul className="text-destructive list-disc ps-5 text-xs">
          {losses.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </>
  )
}
