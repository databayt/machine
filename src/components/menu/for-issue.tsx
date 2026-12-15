"use client"

// For this issue — how the issue on the banner gets done. The wide part is the definition of work done, as one
// paragraph. Beside it, quietly: who does it (a person, Kun now, or a long run), the issues it waits for or opens
// up, what is useful here, and last "Queue issues". All of it is read from the issue, so a flip of the banner draws
// the next one whole.
import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { tr } from "../chat/config"
import { assignIssue, issueAssignees } from "../tasks/actions"
import type { BannerIssue, Person } from "../tasks/issues"
import { openExternal } from "../brainstorm/actions"
import { handOffClick, handOffHome } from "../chat/handoff"
import { copy, promptHref } from "./config"
import { paragraph, type Execution } from "./execution"
import { collectKit, type KitItem } from "./issue-kit"
import { issuePrompt } from "./issue-line"
import { LongBar, type LongControl } from "./long-bar"
import { dueShort } from "./plan-pure"

const MAX_LINKS = 5
const MAX_HELPS = 4
const focus = "outline-none focus-visible:underline focus-visible:underline-offset-4"
const line = cn("block min-w-0 max-w-full truncate text-start text-sm font-medium text-foreground", focus)
const muted = "text-xs text-muted-foreground"
const quietButton = cn("text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50", focus)

export function ForIssue({
  lang,
  issue,
  exec,
  long,
  needs,
  onNavigate,
}: {
  lang: Locale
  issue: BannerIssue
  exec: Execution
  /** "Go long" for this issue; absent when kun has nothing to offer. */
  long?: LongControl
  /** The "Queue issues" link, last in the side column; absent when nothing waits. */
  needs?: React.ReactNode
  onNavigate?: () => void
}): React.JSX.Element {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const router = useRouter()
  const go = (prompt: string) => {
    onNavigate?.()
    handOffHome(router, lang, prompt)
  }
  const helps = collectKit({ issue, toolkit: issue.toolkit, workflows: [], keywords: [], max: 12 })
    .filter((k) => k.kind !== "repo" && k.kind !== "readme")
    .slice(0, MAX_HELPS)

  return (
    <section aria-label={t(copy.forIssue)} className="min-w-0">
      <div className="grid min-w-0 gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="flex min-w-0 flex-col gap-3 self-start rounded-2xl bg-background p-6">
          <h2 className="text-sm text-muted-foreground">{t(exec.from === "acceptance" ? copy.execDone : copy.execPlan)}</h2>
          {exec.steps.length > 0 ? (
            <p dir="auto" className="text-base leading-7">{paragraph(exec.steps)}</p>
          ) : (
            <p className="text-base text-muted-foreground">{t(copy.execNone)}</p>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-7 lg:pt-6">
          <Side label={t(copy.execWho)}>
            {(exec.owner || exec.due) && (
              <p className="text-sm">
                {exec.owner && (
                  <>
                    {t(copy.execFor)} <bdi className="font-medium capitalize">{exec.owner}</bdi>
                  </>
                )}
                {exec.owner && exec.due && " · "}
                {exec.due && (
                  <>
                    {t(copy.cfgDue)} <bdi>{dueShort(exec.due, isAr)}</bdi>
                  </>
                )}
              </p>
            )}
            <Assign lang={lang} issue={issue} />
            <Link
              href={promptHref(lang, issuePrompt(issue))}
              onClick={(e) => {
                onNavigate?.()
                handOffClick(router, lang, issuePrompt(issue))(e)
              }}
              className={line}
            >
              {t(copy.execKun)}
            </Link>
            {long && <LongBar lang={lang} long={long} />}
          </Side>

          {exec.links.length > 0 && (
            <Side label={t(copy.execLinks)}>
              {exec.links.slice(0, MAX_LINKS).map((l) => (
                <div key={l.key} className="w-full min-w-0">
                  <p className={muted}>
                    {t(copy.linkKinds[l.kind])} <bdi dir="ltr">{l.key}</bdi>
                  </p>
                  <button type="button" dir="auto" title={l.title} onClick={() => void openExternal(l.url)} className={line}>
                    {l.title}
                  </button>
                </div>
              ))}
            </Side>
          )}

          {helps.length > 0 && (
            <Side label={t(copy.execHelps)}>
              {helps.map((k) => (
                <Help key={k.id} item={k} lang={lang} issue={issue} go={go} />
              ))}
            </Side>
          )}

          {needs}
        </div>
      </div>
    </section>
  )
}

function Side({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <h2 className="text-sm text-muted-foreground">{label}</h2>
      {children}
    </div>
  )
}

/** Who is on it on GitHub, and Assign: the repo's people are asked for on the tap, and a name assigns. */
function Assign({ lang, issue }: { lang: Locale; issue: BannerIssue }): React.JSX.Element {
  const t = tr(lang === "ar")
  const [on, setOn] = useState<Person[]>(issue.assignees)
  const [open, setOpen] = useState(false)
  const [people, setPeople] = useState<Person[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function toggle() {
    setOpen(!open)
    setFailed(false)
    if (open || people) return
    try {
      setPeople(await issueAssignees(issue.repo))
    } catch {
      setOpen(false)
      setFailed(true)
    }
  }
  async function assign(login: string) {
    setBusy(true)
    setFailed(false)
    try {
      setOn(await assignIssue(issue.repo, issue.number, login))
      setOpen(false)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const free = people?.filter((p) => !on.some((x) => x.login === p.login))
  return (
    <>
      {on.length > 0 && (
        <p className="text-sm">
          {t(copy.assignedTo)} <bdi dir="ltr" className="font-medium">{on.map((p) => p.login).join(", ")}</bdi>
        </p>
      )}
      <button type="button" aria-expanded={open} className={line} onClick={() => void toggle()}>
        {t(copy.assign)}
      </button>
      {open && !free && <p className={muted}>{t(copy.loadingTeam)}</p>}
      {open && free?.length === 0 && <p className={muted}>{t(copy.noTeam)}</p>}
      {open && free && free.length > 0 && (
        <ul className="flex max-h-48 w-full flex-col gap-1 overflow-y-auto">
          {free.map((p) => (
            <li key={p.login}>
              <button type="button" dir="ltr" disabled={busy} className={quietButton} onClick={() => void assign(p.login)}>
                {p.login}
              </button>
            </li>
          ))}
        </ul>
      )}
      {failed && <p className="text-xs text-destructive">{t(copy.issueFailed)}</p>}
    </>
  )
}

/** One useful thing: an address opens, a word or a ready prompt goes to the chat, a metric is only read. */
function Help({ item, lang, issue, go }: { item: KitItem; lang: Locale; issue: BannerIssue; go: (prompt: string) => void }): React.JSX.Element {
  const title = (lang === "ar" && item.title_ar) || item.title
  const word = item.keyword ?? item.formula
  const act = item.url
    ? () => void openExternal(item.url!)
    : item.prompt
      ? () => go(item.prompt!)
      : word
        ? () => go(`${word} — ${issuePrompt(issue).replace(/^Fix /, "")}`)
        : null
  return act ? (
    <button type="button" dir="auto" title={item.why || undefined} onClick={act} className={line}>
      {title}
    </button>
  ) : (
    <p dir="auto" title={item.why || undefined} className="max-w-full truncate text-sm text-muted-foreground">
      {title}
    </p>
  )
}

/** The view while the first list is on its way: the same two shapes, so nothing moves when it lands. */
export function IssuesSkeleton(): React.JSX.Element {
  const bar = "animate-pulse rounded bg-muted motion-reduce:animate-none"
  return (
    <div aria-busy="true" className="flex min-w-0 flex-col gap-10">
      <div className="flex h-[11.1875rem] flex-col justify-between rounded-md border border-[#54aeff66] bg-background p-4">
        <div className={cn(bar, "h-6 w-2/3")} />
        <div className={cn(bar, "h-4 w-1/3")} />
        <div className={cn(bar, "h-8 w-32")} />
      </div>
      <div className="flex flex-col gap-4 rounded-2xl bg-background p-6 lg:me-[20rem]">
        {["w-3/4", "w-2/3", "w-1/2"].map((w) => (
          <div key={w} className={cn(bar, "h-4", w)} />
        ))}
      </div>
    </div>
  )
}
