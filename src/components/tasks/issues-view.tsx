"use client"

// tasks — the Issues tab: the open GitHub issues of the selected department and repo, one row each (priority mark, title, who has it,
// Take, and a ⋯ menu for Open / Assign / Reply). Rows come from `gh` through the same `issues` command the banner reads; every write
// (take, assign, reply) runs on a click only, with a busy state and its error on the row.
import { useEffect, useMemo, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { liveKey } from "@/lib/live-lease"
import { useLive } from "@/lib/use-live"
import { cn } from "@/lib/utils"

import { getProfile } from "../profile/actions"
import { useInMachine } from "../shell/content"
import { Muted } from "../support/parts"
import { getIssues, issuesWatch } from "./actions"
import { issuesCopy as copy } from "./config"
import { filterIssues, mergeIssues, sortIssues, type IssueFilter, type IssuesView, type Person } from "./issues"
import { AssignDialog, ReplyDialog, type Dialogs } from "./issue-dialogs"
import { IssueRow, reasonText } from "./issue-row"

/** Rust asks `gh` this often (it is a GitHub call) while this window holds the lease. */
const REFRESH_MS = 120_000
/** The rows shown before "Show all". */
const FIRST = 20

export function IssuesTab({ dept, repo, sub = "", lang }: { dept: string; repo: string; sub?: string; lang: Locale }): React.JSX.Element | null {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const [login, setLogin] = useState<string | null>(null)
  const [filter, setFilter] = useState<IssueFilter>("all")
  const [all, setAll] = useState(false)
  // Who is on an issue now, for the ones this visit changed (what `gh` answered).
  const [people, setPeople] = useState<Record<string, Person[]>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [dialog, setDialog] = useState<Dialogs>(null)
  // One producer per lane: its event carries the lane in its name, so another lane's rows never arrive here.
  const { value } = useLive<IssuesView>({
    event: `${liveKey("tasks-issues", dept, repo, ...(sub ? [sub] : []))}://live`,
    load: () => getIssues(dept, repo ? [repo] : [], sub),
    watch: (on) => issuesWatch(on, dept, repo, sub),
    renewMs: REFRESH_MS,
    enabled: inApp === true,
  })
  const mine = useMemo(
    () => (value ? { issues: mergeIssues(value.issues, []).filter((i) => !repo || i.repo === repo), reason: value.reason } : null),
    [value, repo],
  )

  useEffect(() => {
    setAll(false)
    setPeople({})
    setErrors({})
  }, [dept, repo, sub])
  useEffect(() => {
    let live = true
    // The GitHub name learned from an earlier Take; else the profile's.
    const known = readGithub()
    if (known) setLogin(known)
    else void getProfile().then((p) => live && setLogin(p?.github || p?.login || null))
    return () => {
      live = false
    }
  }, [])

  const rows = useMemo(() => sortIssues((mine?.issues ?? []).map((i) => ({ ...i, assignees: people[i.key] ?? i.assignees }))), [mine, people])
  const counts = useMemo(
    () => ({ all: rows.length, mine: filterIssues(rows, "mine", login).length, free: filterIssues(rows, "free", login).length }),
    [rows, login],
  )
  const kinds = [counts.mine > 0, counts.free > 0, counts.all - counts.mine - counts.free > 0].filter(Boolean).length
  const shown = filterIssues(rows, kinds > 1 ? filter : "all", login)
  const visible = all ? shown : shown.slice(0, FIRST)

  const run = async (key: string, f: () => Promise<void>) => {
    setBusy(key)
    setErrors((e) => ({ ...e, [key]: "" }))
    try {
      await f()
    } catch (e) {
      setErrors((m) => ({ ...m, [key]: String(e instanceof Error ? e.message : e) }))
    } finally {
      setBusy(null)
    }
  }
  if (!inApp) return null
  if (!mine) return <Muted>{t(copy.loading)}</Muted>

  return (
    <div className="flex flex-col gap-2">
      {mine.reason ? <Muted>{reasonText(mine.reason, t)}</Muted> : null}
      {kinds > 1 ? (
        <div className="flex flex-wrap gap-2" role="group">
          {(["all", "mine", "free"] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              aria-label={`${t(FILTER[f])} ${counts[f]}`}
              onClick={() => setFilter(f)}
              className={cn("rounded-full border px-3 py-1 text-sm", filter === f ? "border-foreground font-medium" : "text-muted-foreground border-border")}
            >
              {t(FILTER[f])} <span className="tabular-nums">{counts[f]}</span>
            </button>
          ))}
        </div>
      ) : null}
      {!mine.reason && rows.length === 0 ? <Muted>{t(copy.none)}</Muted> : null}
      {rows.length > 0 && shown.length === 0 ? <Muted>{t(copy.noneFilter)}</Muted> : null}
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {visible.map((i) => (
          <li key={i.key} className="py-1.5">
            <IssueRow
              issue={i}
              login={login}
              isAr={isAr}
              lang={lang}
              busy={busy === i.key}
              error={errors[i.key] || null}
              onTaken={(p) => {
                setPeople((m) => ({ ...m, [i.key]: p }))
                // Take is offered on a free issue only, so the one person on it now is the signed-in GitHub account.
                if (p.length === 1) {
                  setLogin(p[0].login)
                  writeGithub(p[0].login)
                }
              }}
              run={(f) => run(i.key, f)}
              onDialog={(kind) => setDialog({ kind, issue: i })}
            />
          </li>
        ))}
      </ul>
      {shown.length > visible.length ? (
        <button type="button" className="text-muted-foreground self-start text-sm underline-offset-2 hover:underline" onClick={() => setAll(true)}>
          {t(copy.showAll)} <span className="tabular-nums">{shown.length}</span>
        </button>
      ) : null}
      <AssignDialog dialog={dialog} t={t} onClose={() => setDialog(null)} onDone={(key, p) => setPeople((m) => ({ ...m, [key]: p }))} />
      <ReplyDialog dialog={dialog} t={t} onClose={() => setDialog(null)} />
    </div>
  )
}

const GITHUB_KEY = "kun.github.login"
const readGithub = (): string | null => {
  try {
    return localStorage.getItem(GITHUB_KEY)
  } catch {
    return null
  }
}
const writeGithub = (login: string) => {
  try {
    localStorage.setItem(GITHUB_KEY, login)
  } catch {}
}

const FILTER = { all: copy.filterAll, mine: copy.filterMine, free: copy.filterFree }
