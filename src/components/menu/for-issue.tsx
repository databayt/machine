"use client"

// For this issue — how the issue on the banner gets done. The plan is the wide part: its steps in order, each one
// a tap away from the chat, and "Split into steps" when they are too big. Beside it, quietly: who does it (a
// person, Kun now, or a long run), the issues it waits for or opens up, and what is useful here. Everything but
// the planner's own preview is read from the issue, so a flip of the banner draws the next one whole.
import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CheckIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { tr } from "../chat/config"
import { copy as splitCopy } from "../gabriel/config"
import { PlanCard } from "../gabriel/plan-card"
import { assignIssue, issueAssignees } from "../tasks/actions"
import type { BannerIssue, Person } from "../tasks/issues"
import { openExternal } from "../brainstorm/actions"
import { handOffClick, handOffHome } from "../chat/handoff"
import { copy, promptHref } from "./config"
import { splitAsk, stepPrompt, type Execution } from "./execution"
import { collectKit, type KitItem } from "./issue-kit"
import { issuePrompt } from "./issue-line"
import { LongBar, type LongControl } from "./long-bar"
import { dueShort } from "./plan-pure"

const MAX_STEPS = 8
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
  split,
  onSplit,
  long,
  onNavigate,
}: {
  lang: Locale
  issue: BannerIssue
  exec: Execution
  /** The planner's preview is open for this issue. */
  split: boolean
  onSplit: (open: boolean) => void
  /** "Go long" for this issue; absent when kun has nothing to offer. */
  long?: LongControl
  onNavigate?: () => void
}): React.JSX.Element {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const router = useRouter()
  const go = (prompt: string) => {
    onNavigate?.()
    handOffHome(router, lang, prompt)
  }
  const shown = exec.steps.slice(0, MAX_STEPS)
  const more = exec.steps.length - shown.length
  const helps = collectKit({ issue, toolkit: issue.toolkit, workflows: [], keywords: [], max: 12 })
    .filter((k) => k.kind !== "repo" && k.kind !== "readme")
    .slice(0, MAX_HELPS)

  return (
    <section aria-label={t(copy.forIssue)} className="flex min-w-0 flex-col gap-4">
      {issue.labels.length > 0 && (
        <ul aria-label={t(copy.labels)} className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", muted)}>
          {issue.labels.map((l, i) => (
            <li key={l} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden className="opacity-40">·</span>}
              <span dir="auto">{l}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="grid min-w-0 gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="flex min-w-0 flex-col gap-5 self-start rounded-2xl bg-background p-6">
          <h2 className="text-sm text-muted-foreground">{t(exec.from === "acceptance" && !split ? copy.execDone : copy.execPlan)}</h2>
          {split ? (
            <PlanCard
              ask={splitAsk(issue)}
              repo={issue.repo}
              lang={lang}
              onCancel={() => onSplit(false)}
              onPick={(s) => go(stepPrompt(issue, s.acceptance ? `${s.title} (done when: ${s.acceptance})` : s.title))}
            />
          ) : (
            <>
              {shown.length === 0 && <p className="text-base text-muted-foreground">{t(copy.execNone)}</p>}
              <ol className="flex flex-col">
                {shown.map((s, i) => (
                  <li key={`${i}:${s.text}`} className="relative flex min-w-0 gap-4 pb-5 last:pb-0">
                    {i < shown.length - 1 && <span aria-hidden className="absolute start-3 top-7 bottom-1 w-px bg-border" />}
                    <span
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full text-xs tabular-nums",
                        i === exec.next ? "bg-foreground text-background" : "bg-muted text-muted-foreground",
                      )}
                    >
                      {s.done ? <CheckIcon aria-label={t(copy.stepDone)} className="size-3.5" /> : i + 1}
                    </span>
                    <button
                      type="button"
                      dir="auto"
                      onClick={() => go(stepPrompt(issue, s.text))}
                      className={cn("min-w-0 text-start text-base leading-6", focus, s.done && "text-muted-foreground")}
                    >
                      {s.text}
                    </button>
                  </li>
                ))}
              </ol>
              {more > 0 && (
                <p className="text-sm text-muted-foreground">
                  <span dir="ltr">+{more}</span> {t(copy.planMore)}
                </p>
              )}
              <button type="button" className={cn(quietButton, "self-start")} onClick={() => onSplit(true)}>
                {t(splitCopy.split)}
              </button>
            </>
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
      <div className="flex h-[9.1875rem] flex-col justify-between rounded-md border border-[#54aeff66] bg-background p-4">
        <div className={cn(bar, "h-6 w-2/3")} />
        <div className={cn(bar, "h-8 w-32")} />
      </div>
      <div className="flex flex-col gap-5 rounded-2xl bg-background p-6 lg:me-[20rem] lg:mt-8">
        {["w-3/4", "w-2/3", "w-1/2"].map((w) => (
          <div key={w} className="flex items-center gap-4">
            <div className={cn(bar, "size-6 rounded-full")} />
            <div className={cn(bar, "h-4", w)} />
          </div>
        ))}
      </div>
    </div>
  )
}
