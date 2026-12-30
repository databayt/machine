"use client"

// signin — "Sign in everything": walks the plan one job at a time. A job ends on what the computer itself says (the
// step's own check, the seat's page, the keys), never on the page's word alone.
import { useCallback, useEffect, useRef, useState } from "react"

import { accountsRecipes, accountsSetupWithAgent, accountsStatus, entityGet } from "../accounts/actions"
import { webSignin } from "../brainstorm/actions"
import { conciergeGithubStart, conciergeTaskClose, conciergeTaskOpen, conciergeTaskPoll, readinessRun, readinessState } from "../setup/actions"
import { resultText } from "../setup/signin"
import { isPassing } from "../setup/stage-status"
import type { TaskStatus } from "../setup/types"
import { allCopy as c } from "./config"
import { lastLine, plan, signinSteps, type Job } from "./all-pure"

export type Phase = "waiting" | "working" | "done" | "left"
export interface Row {
  job: Job
  phase: Phase
  line: string
}

const PAGE_LIMIT_MS = 15 * 60_000
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const words = (e: unknown) => String(e instanceof Error ? e.message : e)

/** Checks these steps on the computer; another run may hold the lock for a moment. */
async function check(ids: string[]): Promise<void> {
  for (let n = 0; ; n++) {
    try {
      await readinessRun("check", undefined, ids)
      return
    } catch (e) {
      if (n >= 4) throw e
      await wait(3000)
    }
  }
}

export function useSigninAll(isAr: boolean, after?: () => void) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState<{ id: string; status: TaskStatus } | null>(null)
  const here = useRef(true)
  const busy = useRef(false)
  const skipped = useRef(false)
  const stopped = useRef(false)
  const t = useCallback((k: { en: string; ar: string }) => (isAr ? k.ar : k.en), [isAr])

  useEffect(() => {
    here.current = true
    return () => void (here.current = false)
  }, [])

  /** Opens the job's page and follows it to its end; null when it went through, else why not. */
  const follow = useCallback(
    async (job: Extract<Job, { kind: "page" }>): Promise<string | null> => {
      if (job.task === "github-device") await conciergeGithubStart()
      const id = await conciergeTaskOpen(job.step, job.task)
      const until = Date.now() + PAGE_LIMIT_MS
      try {
        while (here.current && !skipped.current && !stopped.current && Date.now() < until) {
          await wait(1000)
          const status = await conciergeTaskPoll(id)
          if (status.state === "done") return null
          if (status.state === "error") return status.detail || t(c.failed)
          if (here.current) setPage({ id, status })
        }
        return t(skipped.current || stopped.current ? c.skipped : c.timeout)
      } finally {
        if (here.current) setPage(null)
        await conciergeTaskClose(id)
      }
    },
    [t],
  )

  const doJob = useCallback(
    async (job: Job): Promise<{ ok: boolean; line: string }> => {
      if (job.kind === "hand") return { ok: false, line: job.why }
      if (job.kind === "seat") {
        const r = await webSignin(job.seat)
        return { ok: r.ok, line: r.ok ? "" : resultText(r, isAr) }
      }
      if (job.kind === "page") {
        const why = await follow(job)
        if (why) return { ok: false, line: why }
        await check([job.step])
        const step = (await readinessState())?.steps.find((s) => s.id === job.step)
        return step && isPassing(step.status) ? { ok: true, line: "" } : { ok: false, line: step?.detail || t(c.failed) }
      }
      let said = ""
      await accountsSetupWithAgent(job.recipe, job.target, (e) => {
        if (e.kind === "text") said += e.text
        else if (e.kind === "error") said += `\n${e.message}`
      })
      const mine = ((await accountsStatus(false))?.rows ?? []).filter((r) => r.service === job.name.en)
      const ok = mine.length > 0 && mine.every((r) => r.state !== "missing")
      return { ok, line: ok ? "" : lastLine(said) || t(c.failed) }
    },
    [follow, isAr, t],
  )

  const start = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    stopped.current = false
    setRunning(true)
    setError(null)
    setRows(null)
    try {
      const before = await readinessState()
      const ids = signinSteps(before?.steps ?? [], before?.removed ?? [])
      if (ids.length) await check(ids)
      const [view, status, recipes, entity] = await Promise.all([
        readinessState(),
        accountsStatus(false).catch(() => null),
        accountsRecipes().catch(() => []),
        entityGet().catch(() => null),
      ])
      const jobs = plan(view?.steps ?? [], view?.removed ?? [], status?.rows ?? [], recipes, entity?.brands ?? [])
      if (!here.current) return
      setRows(jobs.map((job) => ({ job, phase: "waiting", line: "" })))
      const mark = (key: string, phase: Phase, line: string) => here.current && setRows((l) => l?.map((r) => (r.job.key === key ? { ...r, phase, line } : r)) ?? l)
      for (const job of jobs) {
        if (!here.current) return
        if (stopped.current) {
          mark(job.key, "left", t(c.skipped))
          continue
        }
        skipped.current = false
        mark(job.key, "working", "")
        const out = await doJob(job).catch((e) => ({ ok: false, line: words(e) }))
        mark(job.key, out.ok ? "done" : "left", out.line)
      }
    } catch (e) {
      if (here.current) setError(words(e))
    } finally {
      busy.current = false
      if (here.current) {
        setRunning(false)
        window.dispatchEvent(new Event("kun:readiness"))
        after?.()
      }
    }
  }, [after, doJob, t])

  return { rows, running, error, page, start, skip: () => void (skipped.current = true), stop: () => void (stopped.current = true) }
}
