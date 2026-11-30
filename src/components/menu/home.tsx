"use client"

// The Issues view: the work area the mega menu opens on (the banner, the department's workflows, its
// keywords, then the upcoming issues as cards), also the page at `/issues/`. It loads its own data each
// time it becomes active.
//
// When the banner states one issue, the view is about that issue: banner, its plan, the workflow and
// keywords narrowed to it, then the queue in two groups.
import { useEffect, useMemo, useState } from "react"

import type { Locale } from "@/components/local/config"
import { tr } from "../chat/config"
import { stationPlan } from "../pack/actions"
import { getProfile, type MachineProfile } from "../profile/actions"
import { useInMachine } from "../shell/content"
import { Banner } from "./banner"
import { copy } from "./config"
import { loadHealth, loadTasks, type HealthReport, type TasksView } from "./data"
import { groups, Issues, upcoming } from "./issues"
import { Keywords } from "./keywords"
import { issuePlan, parsePlan, type Plan } from "./plan-pure"
import { IssuePlanCard } from "./plan"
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
  const [tasksLoading, setTasksLoading] = useState(false)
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
    setTasksLoading(true)
    loadTasks(dept).then((v) => {
      if (!live) return
      setTasks(v)
      setTasksLoading(false)
    })
    return () => {
      live = false
    }
  }, [active, inApp, dept])

  const current = profile?.departments.find((d) => d.name === dept)
  const queue = useMemo(() => upcoming(tasks, profile?.login), [tasks, profile?.login])
  const lists = useMemo(() => groups(tasks, profile?.login), [tasks, profile?.login])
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
  const view = useMemo(() => (issue ? issuePlan(issue, plan, lang === "ar") : null), [issue, plan, lang])
  // With a plan to show, the generic rows narrow to the issue; otherwise they are today's.
  const planned = !!view && !view.empty
  const workflows = useMemo(
    () =>
      workflowsFor({
        lang,
        dept: current,
        hidden: profile?.hidden ?? [],
        only: planned ? { formula, skills: plan?.skills ?? [] } : undefined,
      }),
    [lang, current, profile?.hidden, planned, formula, plan],
  )

  if (!(inApp && profile && profile.departments.length > 0))
    return <p className={quiet}>{inApp ? t(copy.noDept) : t(copy.appOnly)}</p>
  const done = () => onNavigate?.()
  return (
    <div className="flex min-w-0 flex-col gap-10">
      <Banner items={spotlight} lang={lang} onNavigate={done} />
      {planned && <IssuePlanCard lang={lang} plan={view} issueRef={issue ? `${issue.repo}#${issue.number}` : undefined} />}
      <Workflows lang={lang} workflows={workflows} />
      {/* The plan card already lists the issue's keywords; the department's cloud returns when there is no plan. */}
      {!planned && <Keywords lang={lang} department={current} />}
      <Issues lang={lang} view={tasks} due={lists.due} queued={lists.queued} login={profile.login} loading={tasksLoading} onStarted={done} />
    </div>
  )
}
