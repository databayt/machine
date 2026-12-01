"use client"

// The Issues view: the work area the mega menu opens on (the banner, the department's workflows, its
// keywords), also the page at `/issues/`. It loads its own data each time it becomes active.
//
// The banner cycles the real open issues (GitHub's through `gh`, merged with kun's tasks). The issue on
// show is the view's subject: its plan, and the workflows and keywords, re-rank against it on every flip.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import type { Locale } from "@/components/local/config"
import { tr } from "../chat/config"
import { longResume, longStart, longStatus, longStop, type LongList } from "../long/actions"
import { longOffer, POLL_MS, runForTask, shouldPoll } from "../long/pure"
import { stationPlan } from "../pack/actions"
import { getIssues } from "../tasks/actions"
import { mergeIssues, type BannerIssue, type GhIssue } from "../tasks/issues"
import { getProfile, type MachineProfile } from "../profile/actions"
import { useInMachine } from "../shell/content"
import { Banner } from "./banner"
import { copy } from "./config"
import { loadHealth, loadTasks, type HealthReport, type TasksView } from "./data"
import { rankForIssue } from "./issue-rank"
import { Keywords } from "./keywords"
import { upcoming } from "./queue"
import { issuePlan, parsePlan, withRunSteps, type Plan } from "./plan-pure"
import { IssuePlanCard, type LongControl } from "./plan"
import { bannerTask, rankSpotlight, type SpotlightInput } from "./spotlight"
import { quiet } from "./ui"
import { useDepartment } from "./use-department"
import { useUnread } from "./unread"
import { workflowsFor, Workflows } from "./workflows"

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
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const { dept } = useDepartment()
  const unread = useUnread(inApp === true)
  const [profile, setProfile] = useState<MachineProfile | null>(null)
  const [tasks, setTasks] = useState<TasksView | null>(null)
  const [ghIssues, setGhIssues] = useState<GhIssue[]>([])
  const [activeIssue, setActiveIssue] = useState<BannerIssue | null>(null)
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
    return () => {
      live = false
    }
  }, [active, inApp, dept])

  const current = profile?.departments.find((d) => d.name === dept)
  const repoNames = useMemo(() => (current?.repos ?? []).map((r) => r.name), [current])
  const repoKey = repoNames.join(",")

  // GitHub's open issues through `gh`, ranked to the department's repos. Empty (never an error) when gh is missing.
  useEffect(() => {
    if (!active || !inApp || !dept) return
    let live = true
    void getIssues(dept, repoKey ? repoKey.split(",") : []).then((v) => live && setGhIssues(v.issues))
    return () => {
      live = false
    }
  }, [active, inApp, dept, repoKey])
  const queue = useMemo(() => upcoming(tasks, profile?.login), [tasks, profile?.login])
  // Both sources, one entry per repo#number: `gh`'s ranked list, then the kun tasks it did not list.
  const issues = useMemo(() => mergeIssues(ghIssues, [...(tasks?.mine ?? []), ...(tasks?.board ?? [])]), [ghIssues, tasks])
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
  // The issue the banner states, and kun's plan for the formula it was filled from (none = no call).
  // With real issues on the banner it is the one on show (when kun has it as a task); else the spotlight's.
  const issue = useMemo(() => {
    if (issues.length === 0) return bannerTask(input)
    const id = activeIssue?.taskId
    return (id && [...(tasks?.mine ?? []), ...(tasks?.board ?? [])].find((t) => t.id === id)) || null
  }, [input, issues.length, activeIssue, tasks])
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
  // What the ranking reads of the issue on show: the banner's, or (spotlight) the task the plan is for.
  const subject = useMemo(
    () =>
      activeIssue
        ? { title: activeIssue.title, labels: activeIssue.labels, body: activeIssue.body }
        : issue
          ? { title: issue.title, labels: [issue.department], body: issue.body }
          : null,
    [activeIssue, issue],
  )
  // Four cards, the ones closest to the issue on show; they move when the banner flips.
  const workflows = useMemo(
    () =>
      rankForIssue(workflowsFor({ lang, dept: current, hidden: profile?.hidden ?? [] }), subject, (w) => `${w.title} ${w.description}`).slice(
        0,
        4,
      ),
    [lang, current, profile?.hidden, subject],
  )

  if (!(inApp && profile && profile.departments.length > 0))
    return <p className={quiet}>{inApp ? t(copy.noDept) : t(copy.appOnly)}</p>
  const done = () => onNavigate?.()
  return (
    <div className="flex min-w-0 flex-col gap-10">
      <Banner issues={issues} items={spotlight} lang={lang} login={profile.login} onNavigate={done} onIndexChange={setActiveIssue} />
      {view && (planned || long) && (
        <IssuePlanCard
          key={issue?.id}
          lang={lang}
          plan={view}
          issueRef={issue ? `${issue.repo}#${issue.number}` : undefined}
          long={long}
        />
      )}
      <Workflows lang={lang} workflows={workflows} />
      <Keywords lang={lang} department={current} issue={subject} />
    </div>
  )
}
