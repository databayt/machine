"use client"

// The Issues view: the work area the mega menu opens on, also the page at `/issues/`.
//
// The banner is the simple card. It cycles through the newest issues kun's sprint/CEO generators opened for THIS
// machine's lane — its department and that department's repository, both from Settings (no filter on the page).
// Under it, how the issue on show gets done (for-issue.tsx).
//
// Loading: the lane's last list shows at once (this session's from memory, the last run's from the Rust snapshot)
// and the fresh one swaps in behind it. Until there is one, a skeleton of the same shape, never another view.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import type { Locale } from "@/components/local/config"
import { onIssuesFresh } from "@/lib/fresh"
import { useVisibleInterval } from "@/lib/use-visible-interval"
import { tr } from "../chat/config"
import { longResume, longStart, longStatus, longStop, type LongList } from "../long/actions"
import { longOffer, POLL_MS, runForTask, shouldPoll } from "../long/pure"
import { matchText, stationPlan } from "../pack/actions"
import { getProfile, type MachineProfile } from "../profile/actions"
import { loadNeeds } from "../needs/actions"
import { REFRESH_MS } from "../needs/config"
import { NeedsDialog } from "../needs/content"
import { loadSettings } from "../settings/actions"
import { useInMachine } from "../shell/content"
import { getGeneratedIssues } from "../tasks/actions"
import { mergeIssues, type BannerIssue, type IssuesView } from "../tasks/issues"
import { Banner } from "./banner"
import { copy, DEPT_EVENT } from "./config"
import { execution } from "./execution"
import { ForIssue, IssuesSkeleton } from "./for-issue"
import { parseKunLine } from "./issue-line"
import type { LongControl } from "./long-bar"
import { parseChecklist, parsePlan, type Plan } from "./plan-pure"
import { stripDeptPrefix } from "./toolkit"
import { quiet } from "./ui"
import { useDepartment } from "./use-department"

interface Lane {
  dept: string
  repo: string
  issues: BannerIssue[]
  /** Why the list is empty, when `gh` could not answer. */
  reason: string | null
}

// Kept for the session: the view unmounts with the menu, and coming back must not start from nothing.
let lastProfile: MachineProfile | null = null
let lastLane: Lane | null = null
const plans = new Map<string, Plan | null>()

/** Kun's plan for an issue that writes no steps of its own; one that does needs no call. */
async function planFor(dept: string, issue: BannerIssue): Promise<Plan | null> {
  const key = `${dept}:${issue.key}`
  const known = plans.get(key)
  if (known !== undefined) return known
  if (parseChecklist(issue.body, "steps").length > 0 || parseChecklist(issue.body, "acceptance").length > 0) return null
  const formula = parseKunLine(issue.body).formula ?? (await matchText(dept, stripDeptPrefix(issue.title), issue.repo)).id
  const found = formula ? parsePlan(await stationPlan(dept, formula, issue.repo)) : null
  plans.set(key, found)
  return found
}

export function MenuHome({
  lang,
  active,
  onNavigate,
}: {
  lang: Locale
  /** Visible now: the data loads (again) when this turns true. */
  active: boolean
  /** A link or a started task left the view (the menu closes). */
  onNavigate?: () => void
}): React.JSX.Element {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const { dept } = useDepartment()
  const [profile, setProfile] = useState<MachineProfile | null>(lastProfile)
  const [profileRead, setProfileRead] = useState(lastProfile !== null)
  const [lane, setLane] = useState<Lane | null>(lastLane)
  const [shownKey, setShownKey] = useState<string | null>(null)

  useEffect(() => {
    if (!inApp) return
    getProfile()
      .then((p) => {
        lastProfile = p
        setProfile(p)
      })
      .catch(() => {})
      .finally(() => setProfileRead(true))
  }, [inApp])

  // The department's repository from Settings, followed while the view is active: the composer saves it without
  // an event of its own, so it is re-read on focus, on a department change and every few seconds while visible.
  const repoNow = useLaneRepo(dept, active && inApp === true)

  // Reloads when the department or its repository changes and each time the view becomes active.
  useEffect(() => {
    if (!active || !inApp || !dept || repoNow === null) return
    let live = true
    let off = () => {}
    void (async () => {
      const repo = repoNow
      const put = (v: IssuesView) => {
        if (!live) return
        lastLane = { dept, repo, issues: mergeIssues(v.issues, []), reason: v.reason }
        setLane(lastLane)
      }
      // Another lane's issues are never shown while this one's load.
      setLane((l) => (l && l.dept === dept && l.repo === repo ? l : null))
      off = onIssuesFresh(dept, repo, put)
      const v = await getGeneratedIssues(dept, repo)
      // A failed read keeps the list already on show.
      if (v.reason && lastLane?.dept === dept && lastLane.repo === repo && lastLane.issues.length > 0) return
      put(v)
    })()
    return () => {
      live = false
      off()
    }
  }, [active, inApp, dept, repoNow])

  const here = lane && lane.dept === dept ? lane : null
  const issues = useMemo(() => here?.issues ?? [], [here])
  const issue = issues.find((i) => i.key === shownKey) ?? issues[0] ?? null

  const [, drawPlan] = useState(0)
  useEffect(() => {
    if (!issue || !dept || plans.has(`${dept}:${issue.key}`)) return
    let live = true
    planFor(dept, issue)
      .then((p) => live && p && drawPlan((n) => n + 1))
      .catch(() => {})
    return () => {
      live = false
    }
    // `issue` is read through its key: the object changes whenever the list reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue?.key, dept])
  const plan = issue ? (plans.get(`${dept}:${issue.key}`) ?? null) : null

  const { run, long } = useLong(issue ? `databayt/${issue.key}` : null, active && inApp === true)
  const exec = useMemo(() => (issue ? execution({ issue, all: issues, plan, run, isAr }) : null), [issue, issues, plan, run, isAr])
  // The issues whose split preview is open, so flipping away and back finds it again.
  const [splits, setSplits] = useState<string[]>([])

  const [needsOpen, setNeedsOpen] = useState(false)
  const needsCount = useNeedsCount(active && inApp === true, needsOpen)

  if (inApp === false) return <p className={quiet}>{t(copy.appOnly)}</p>
  if (profileRead && !profile?.departments.length) return <p className={quiet}>{t(copy.noDept)}</p>
  if (!profile || !here) return <IssuesSkeleton />

  const current = profile.departments.find((d) => d.name === dept)
  const deptTitle = (isAr && current?.title_ar) || current?.title || dept
  const laneName = here.repo ? `${deptTitle} · ${here.repo}` : deptTitle
  return (
    <div className="flex min-w-0 flex-col gap-10">
      {needsCount > 0 && (
        <div className="-mb-6">
          <button type="button" onClick={() => setNeedsOpen(true)} className="text-muted-foreground text-sm underline-offset-4 hover:underline">
            {t({ en: "Needs you", ar: "يحتاجك" })} · {needsCount.toLocaleString(isAr ? "ar-u-nu-latn" : "en")}
          </button>
        </div>
      )}
      <NeedsDialog lang={lang} open={needsOpen} onOpenChange={setNeedsOpen} />
      <Banner
        key={`${here.dept}:${here.repo}`}
        issues={issues}
        onIndexChange={(i) => setShownKey(i?.key ?? null)}
        empty={here.reason ?? t(copy.noIssuesFor).replace("{lane}", laneName)}
        items={[]}
        lang={lang}
        login={profile.login}
        onNavigate={onNavigate}
      />
      {issue && exec && (
        <ForIssue
          key={issue.key}
          lang={lang}
          issue={issue}
          exec={exec}
          split={splits.includes(issue.key)}
          onSplit={(open) => setSplits((s) => (open ? [...s, issue.key] : s.filter((k) => k !== issue.key)))}
          long={long}
          onNavigate={onNavigate}
        />
      )}
    </div>
  )
}

/** How many things wait on this person; refreshed every minute while visible and again when the dialog closes. */
function useNeedsCount(on: boolean, dialogOpen: boolean): number {
  const [count, setCount] = useState(0)
  const busy = useRef(false)
  const read = useCallback(async () => {
    if (!on || busy.current) return
    busy.current = true
    try {
      setCount((await loadNeeds())?.rows.length ?? 0)
    } catch {
      // keep the last count
    } finally {
      busy.current = false
    }
  }, [on])
  useEffect(() => {
    if (!dialogOpen) void read()
  }, [read, dialogOpen])
  useVisibleInterval(() => void read(), on && !dialogOpen ? REFRESH_MS : null)
  return count
}

const REPO_POLL_MS = 3000

/** `settings.repo_by_department[dept]` ("" for none); null until read. Re-read on focus, on a department change and while visible. */
function useLaneRepo(dept: string, on: boolean): string | null {
  const [read, setRead] = useState<{ dept: string; repo: string } | null>(null)
  const check = useCallback(() => {
    if (!on || !dept) return
    loadSettings()
      .then((s) => setRead((r) => {
        const repo = s?.repo_by_department?.[dept] ?? ""
        return r && r.dept === dept && r.repo === repo ? r : { dept, repo }
      }))
      .catch(() => {})
  }, [on, dept])
  useEffect(() => {
    check()
    window.addEventListener("focus", check)
    window.addEventListener(DEPT_EVENT, check)
    return () => {
      window.removeEventListener("focus", check)
      window.removeEventListener(DEPT_EVENT, check)
    }
  }, [check])
  useVisibleInterval(check, on && dept ? REPO_POLL_MS : null)
  return read && read.dept === dept ? read.repo : null
}

/**
 * Long runs: kun's list is read once when the view shows, then every 20 seconds, only while it stays visible and
 * only when a run exists for this issue or one was just started. An older kun answers "not available".
 */
function useLong(taskId: string | null, visible: boolean) {
  const [list, setList] = useState<LongList | null>(null)
  const [started, setStarted] = useState<string | null>(null)
  const reading = useRef(false)
  const read = useCallback(async () => {
    if (reading.current) return
    reading.current = true
    try {
      setList(await longStatus())
    } catch {
      // unknown offers nothing
    } finally {
      reading.current = false
    }
  }, [])
  useEffect(() => {
    if (visible) void read()
  }, [visible, read])
  const run = runForTask(list, taskId)
  const justStarted = started !== null && started === taskId && !run
  const polling = shouldPoll({ visible, hasRun: run !== null, justStarted })
  useEffect(() => {
    if (!polling) return
    const tick = setInterval(() => {
      if (document.visibilityState === "visible") void read()
    }, POLL_MS)
    return () => clearInterval(tick)
  }, [polling, read])
  // A started run is "pending" until it shows in the list; if it never does, the button comes back after a while.
  useEffect(() => {
    if (!started) return
    const give = setTimeout(() => setStarted(null), 90_000)
    return () => clearTimeout(give)
  }, [started])
  const long = useMemo<LongControl | undefined>(() => {
    const offer = longOffer(list, taskId)
    if (!taskId || (offer === "none" && !justStarted)) return undefined
    return {
      run,
      offer: offer === "go" && !justStarted,
      pending: justStarted,
      onStart: async () => {
        await longStart(taskId)
        setStarted(taskId)
        await read()
      },
      onStop: async (n) => {
        await longStop(n)
        await read()
      },
      onResume: async (n) => {
        await longResume(n)
        await read()
      },
    }
  }, [list, taskId, run, justStarted, read])
  return { run, long }
}
