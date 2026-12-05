"use client"

// The Issues view: the work area the mega menu opens on (the banner, the department's workflows, its
// keywords), also the page at `/issues/`. It loads its own data each time it becomes active.
//
// The banner is the simple spotlight card, and it stays that card (Abdout, 2026-12-02): it no longer swaps to
// the GitHub-style issue card once `gh` answers. The spotlight's task is the view's subject: its plan, and the
// workflows and keywords, rank against it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import type { Locale } from "@/components/local/config"
import { onTasksFresh } from "@/lib/fresh"
import { tr } from "../chat/config"
import { longResume, longStart, longStatus, longStop, type LongList } from "../long/actions"
import { longOffer, POLL_MS, runForTask, shouldPoll } from "../long/pure"
import { stationPlan } from "../pack/actions"
import { getProfile, type MachineProfile } from "../profile/actions"
import type { Department } from "../profile/types"
import { getIssues } from "../tasks/actions"
import { mergeIssues, type BannerIssue } from "../tasks/issues"
import { useInMachine } from "../shell/content"
import { Banner } from "./banner"
import { copy } from "./config"
import { DepartmentList } from "./departments"
import { stripToolkit } from "./toolkit"
import { loadHealth, loadTasks, type HealthReport, type TasksView } from "./data"
import { Relevant } from "./for-issue"
import { upcoming } from "./queue"
import { issuePlan, parsePlan, withRunSteps, type Plan } from "./plan-pure"
import { IssuePlanCard, type LongControl } from "./plan"
import { bannerTask, rankSpotlight, type SpotlightInput } from "./spotlight"
import { quiet } from "./ui"
import { useDepartment } from "./use-department"
import { useUnread } from "./unread"
import { workflowsFor } from "./workflows"

export function MenuHome({
  lang,
  active,
  onNavigate,
  issuesPage = false,
}: {
  lang: Locale
  /** Visible now: the data loads (again) when this turns true. */
  active: boolean
  /** A link or a started task left the view (the menu closes). */
  onNavigate?: () => void
  /** The Issues page: the banner cycles through GitHub's open issues, filtered by a department pill. */
  issuesPage?: boolean
}): React.JSX.Element {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const { dept } = useDepartment()
  const unread = useUnread(inApp === true)
  const [profile, setProfile] = useState<MachineProfile | null>(null)
  const [tasks, setTasks] = useState<TasksView | null>(null)
  const [health, setHealth] = useState<HealthReport | null>(null)

  useEffect(() => {
    if (!inApp) return
    getProfile().then(setProfile).catch(() => setProfile(null))
  }, [inApp])

  useEffect(() => {
    if (!active || !inApp) return
    loadHealth().then(setHealth)
  }, [active, inApp])

  useEffect(() => {
    if (!active || !inApp || !dept) return
    let live = true
    setTasks(null)
    loadTasks(dept).then((v) => live && setTasks(v))
    // The last-known board shows at once; the fresh one for this department swaps in.
    const off = onTasksFresh(dept, (v) => live && setTasks(v))
    return () => {
      live = false
      off()
    }
  }, [active, inApp, dept])

  const current = profile?.departments.find((d) => d.name === dept)

  // The Issues page only: the pill picked ("" = All; null = none yet, so the saved department stands),
  // the open issues for it, and the one on the banner.
  const [pick, setPick] = useState<string | null>(null)
  const filter = pick ?? dept
  const [ghIssues, setGhIssues] = useState<BannerIssue[]>([])
  const [shown, setShown] = useState<BannerIssue | null>(null)
  useEffect(() => {
    if (!issuesPage || !active || !inApp) return
    let live = true
    getIssues(filter, [])
      .then((v) => live && setGhIssues(mergeIssues(v.issues, [])))
      .catch(() => live && setGhIssues([]))
    return () => {
      live = false
    }
  }, [issuesPage, active, inApp, filter])
  const pills = useMemo(() => {
    if (!issuesPage || !profile) return null
    const all = { name: "", title: "All", title_ar: copy.allDepts.ar } as unknown as Department
    return { departments: [all, ...profile.departments] }
  }, [issuesPage, profile])

  const queue = useMemo(() => upcoming(tasks, profile?.login), [tasks, profile?.login])
  const input = useMemo<SpotlightInput>(
    () => ({
      lang,
      view: tasks,
      tasks: queue,
      login: profile?.login,
      unread,
      health,
      lanes: (current?.quick_actions ?? []).map((q) => ({
        label: lang === "ar" ? q.label_ar : q.label_en,
        prompt: q.prompt,
        detail: (lang === "ar" ? q.description_ar : q.description_en) || "",
      })),
      department: (lang === "ar" && current?.title_ar) || current?.title || "",
    }),
    [lang, tasks, queue, profile?.login, unread, health, current],
  )
  const spotlight = useMemo(() => rankSpotlight(input), [input])
  // The task the spotlight states, and kun's plan for the formula it was filled from (none = no call).
  const issue = useMemo(() => bannerTask(input), [input])
  const formula = issue?.kun.formula ?? issue?.formula ?? null
  const issueRepo = issue?.repo ?? null
  const [plan, setPlan] = useState<Plan | null>(null)
  useEffect(() => {
    setPlan(null)
    if (!formula || !dept) return
    let live = true
    stationPlan(dept, formula, issueRepo)
      .then((raw) => live && setPlan(parsePlan(raw)))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [dept, formula, issueRepo])
  // Long runs: kun's list is read once when the view shows, then every 20 seconds, only while it stays visible and
  // only when a run exists for the banner's issue or one was just started. An older kun answers "not available".
  const taskId = issue?.id ?? null
  const [longList, setLongList] = useState<LongList | null>(null)
  const [justStarted, setJustStarted] = useState(false)
  const reading = useRef(false)
  const readLong = useCallback(async () => {
    if (reading.current) return
    reading.current = true
    try {
      setLongList(await longStatus())
    } finally {
      reading.current = false
    }
  }, [])
  useEffect(() => {
    if (!active || !inApp) return
    void readLong()
  }, [active, inApp, readLong])
  const run = runForTask(longList, taskId)
  const polling = shouldPoll({ visible: active && inApp === true, hasRun: run !== null, justStarted })
  useEffect(() => {
    if (!polling) return
    const tick = setInterval(() => {
      if (document.visibilityState === "visible") void readLong()
    }, POLL_MS)
    return () => clearInterval(tick)
  }, [polling, readLong])
  // A started run is "pending" until it shows in the list; if it never does, the button comes back after a while.
  useEffect(() => {
    if (!justStarted) return
    if (run) {
      setJustStarted(false)
      return
    }
    const give = setTimeout(() => setJustStarted(false), 90_000)
    return () => clearTimeout(give)
  }, [justStarted, run])
  useEffect(() => {
    setJustStarted(false)
  }, [taskId])
  const long = useMemo<LongControl | undefined>(() => {
    const offer = longOffer(longList, taskId)
    if (!taskId || (offer === "none" && !justStarted)) return undefined
    return {
      run,
      offer: offer === "go" && !justStarted,
      pending: offer !== "run" && justStarted,
      onStart: async () => {
        await longStart(taskId)
        setJustStarted(true)
        await readLong()
      },
      onStop: async (n) => {
        await longStop(n)
        await readLong()
      },
      onResume: async (n) => {
        await longResume(n)
        await readLong()
      },
    }
  }, [longList, taskId, run, justStarted, readLong])
  const basePlan = useMemo(() => (issue ? issuePlan(issue, plan, lang === "ar") : null), [issue, plan, lang])
  // The run's own checklist is the one that ticks; the rest of the plan stays as it was.
  const view = useMemo(() => (basePlan ? withRunSteps(basePlan, run) : null), [basePlan, run])
  const planned = !!basePlan && !basePlan.empty
  // What the ranking reads: the task the spotlight (and the plan) is for.
  const subject = useMemo(
    () =>
      shown
        ? { title: shown.title, labels: shown.labels, body: stripToolkit(shown.body) }
        : issue
          ? { title: issue.title, labels: [issue.department], body: issue.body }
          : null,
    [issue, shown],
  )
  // The department's workflows, whole: the section under the banner picks the few that fit the issue.
  const workflows = useMemo(
    () => workflowsFor({ lang, dept: current, hidden: profile?.hidden ?? [] }),
    [lang, current, profile?.hidden],
  )

  if (!(inApp && profile && profile.departments.length > 0))
    return <p className={quiet}>{inApp ? t(copy.noDept) : t(copy.appOnly)}</p>
  const done = () => onNavigate?.()
  return (
    <div className="flex min-w-0 flex-col gap-10">
      {pills && (
        <DepartmentList
          isAr={lang === "ar"}
          profile={pills}
          selected={filter}
          label={t(copy.departments)}
          onSelect={setPick}
        />
      )}
      <Banner
        issues={issuesPage ? ghIssues : undefined}
        onIndexChange={issuesPage ? setShown : undefined}
        items={spotlight}
        lang={lang}
        login={profile.login}
        onNavigate={done}
      />
      {view && (planned || long) && (
        <IssuePlanCard
          key={issue?.id}
          lang={lang}
          plan={view}
          issueRef={issue ? `${issue.repo}#${issue.number}` : undefined}
          long={long}
        />
      )}
      <Relevant lang={lang} department={current} workflows={workflows} subject={subject} issue={issuesPage ? shown : null} />
    </div>
  )
}
