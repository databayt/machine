"use client"

// The Issues view: the work area the mega menu opens on (the banner, the department's workflows, its
// keywords), also the page at `/issues/`. It loads its own data each time it becomes active.
//
// The banner is the simple card. On the Issues page it cycles through the newest issues kun's sprint/CEO
// generators opened for THIS machine's lane — its department and that department's repository, both from
// Settings (no filter on the page). The spotlight's task is the view's subject otherwise: its plan, and the
// workflows and keywords, rank against it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import type { Locale } from "@/components/local/config"
import { onTasksFresh } from "@/lib/fresh"
import { tr } from "../chat/config"
import { longResume, longStart, longStatus, longStop, type LongList } from "../long/actions"
import { longOffer, POLL_MS, runForTask, shouldPoll } from "../long/pure"
import { matchText, packInfo, stationPlan } from "../pack/actions"
import { getProfile, type MachineProfile } from "../profile/actions"
import { loadSettings } from "../settings/actions"
import { getGeneratedIssues } from "../tasks/actions"
import { mergeIssues, type BannerIssue } from "../tasks/issues"
import { useInMachine } from "../shell/content"
import { Banner } from "./banner"
import { copy } from "./config"
import { parseKunLine } from "./issue-line"
import { stripDeptPrefix, stripToolkit } from "./toolkit"
import { loadHealth, loadTasks, type HealthReport, type TasksView } from "./data"
import { Relevant } from "./for-issue"
import { upcoming } from "./queue"
import { issuePlan, parsePlan, withRunSteps, type Plan, type PlanRoute } from "./plan-pure"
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
  /** The Issues page: the banner cycles through the lane's newest generated issues (department + repository from Settings). */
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

  // The Issues page only: the newest generated issues of this machine's lane (department + its repository,
  // both from Settings), and the one on the banner. Reloads when the department changes (`dept`) and each
  // time the view becomes active, which also picks up a repository changed in the composer.
  const [ghIssues, setGhIssues] = useState<BannerIssue[]>([])
  const [lane, setLane] = useState("")
  const [loaded, setLoaded] = useState(false)
  const [shown, setShown] = useState<BannerIssue | null>(null)
  useEffect(() => {
    if (!issuesPage || !active || !inApp || !dept) return
    let live = true
    loadSettings()
      .then(async (s) => {
        const repo = s?.repo_by_department?.[dept] ?? ""
        const v = await getGeneratedIssues(dept, repo)
        if (!live) return
        setLane(repo)
        setLoaded(true)
        setGhIssues(mergeIssues(v.issues, []))
      })
      .catch(() => live && setGhIssues([]))
    return () => {
      live = false
    }
  }, [issuesPage, active, inApp, dept])

  // The plan of the issue on show (Issues page): kun's formula for it (the kun line, else the title's match), then
  // kun's plan for that formula. Cached per issue, null included, so flipping with the arrows never refetches.
  const plans = useRef(new Map<string, Plan | null>())
  const [takePlan, setTakePlan] = useState<Plan | null>(null)
  const shownKey = shown?.key ?? null
  useEffect(() => {
    if (!issuesPage || !shown || !dept) {
      setTakePlan(null)
      return
    }
    const key = `${dept}:${shown.key}`
    if (plans.current.has(key)) {
      setTakePlan(plans.current.get(key) ?? null)
      return
    }
    setTakePlan(null)
    let live = true
    void (async () => {
      const formula = parseKunLine(shown.body).formula ?? (await matchText(dept, stripDeptPrefix(shown.title), shown.repo)).id
      const found = formula ? parsePlan(await stationPlan(dept, formula, shown.repo)) : null
      plans.current.set(key, found)
      if (live) setTakePlan(found)
    })().catch(() => {})
    return () => {
      live = false
    }
    // `shown` is read through its key: the object changes whenever the list reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issuesPage, shownKey, dept])
  const shownKun = useMemo(() => parseKunLine(shown?.body), [shown?.body])
  // The department's default route (its pack): the route card for an issue kun has no plan for.
  const [deptRoute, setDeptRoute] = useState<PlanRoute | null>(null)
  useEffect(() => {
    setDeptRoute(null)
    if (!issuesPage || !dept) return
    let live = true
    packInfo(dept)
      .then((p) => {
        const r = p?.routes.find((x) => x.id === p.default_route) ?? p?.routes[0]
        if (live && r)
          setDeptRoute({ id: r.id, mode: r.mode, lane: r.lane ?? "", agent: r.agent ?? "", model: r.model ?? "", effort: r.effort ?? "", label: { en: r.label_en, ar: r.label_ar } })
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [issuesPage, dept])

  const deptTitle = (lang === "ar" && current?.title_ar) || current?.title || dept
  const laneName = lane ? `${deptTitle} · ${lane}` : deptTitle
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
      <Banner
        issues={issuesPage ? ghIssues : undefined}
        onIndexChange={issuesPage ? setShown : undefined}
        empty={issuesPage && loaded ? t(copy.noIssuesFor).replace("{lane}", laneName) : undefined}
        items={issuesPage ? [] : spotlight}
        lang={lang}
        login={profile.login}
        onNavigate={done}
      />
      {!issuesPage && view && (planned || long) && (
        <IssuePlanCard
          key={issue?.id}
          lang={lang}
          plan={view}
          issueRef={issue ? `${issue.repo}#${issue.number}` : undefined}
          long={long}
        />
      )}
      <Relevant lang={lang} department={current} workflows={workflows} subject={subject} issue={issuesPage ? shown : null} plan={takePlan} kun={shownKun} fallbackRoute={deptRoute} />
    </div>
  )
}
