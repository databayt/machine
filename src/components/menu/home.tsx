"use client"

// The Issues view: the work area the mega menu opens on (the banner, the department's workflows, its
// keywords, then the upcoming issues as cards), also the page at `/issues/`. It loads its own data each
// time it becomes active.
import { useEffect, useMemo, useState } from "react"

import type { Locale } from "@/components/local/config"
import { tr } from "../chat/config"
import { getProfile, type MachineProfile } from "../profile/actions"
import { useInMachine } from "../shell/content"
import { Banner } from "./banner"
import { copy } from "./config"
import { loadHealth, loadTasks, type HealthReport, type TasksView } from "./data"
import { Issues, upcoming } from "./issues"
import { Keywords } from "./keywords"
import { rankSpotlight } from "./spotlight"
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
  const workflows = useMemo(() => workflowsFor({ lang, dept: current, hidden: profile?.hidden ?? [] }), [lang, current, profile?.hidden])
  const spotlight = useMemo(
    () =>
      rankSpotlight({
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

  if (!(inApp && profile && profile.departments.length > 0))
    return <p className={quiet}>{inApp ? t(copy.noDept) : t(copy.appOnly)}</p>
  const done = () => onNavigate?.()
  return (
    <div className="flex min-w-0 flex-col gap-10">
      <Banner items={spotlight} lang={lang} onNavigate={done} />
      <Workflows lang={lang} workflows={workflows} />
      <Keywords lang={lang} department={current} />
      <Issues lang={lang} view={tasks} tasks={queue} login={profile.login} loading={tasksLoading} onStarted={done} />
    </div>
  )
}
