"use client"

// sessions — "Resume all": which group asks to confirm, which one runs, each row's state, and the live job ids.
// Called from SessionsContent at the place its resume state sat, so the hook order is unchanged.
import { useRef, useState } from "react"
import { CheckIcon, Loader2, XIcon } from "lucide-react"

import { ask, stop } from "../chat/actions"
import { listSessions } from "./actions"
import { CONCURRENCY, COPY, type Copy, type RunState } from "./config"
import { isFailure, RESUME_PROMPT, runQueue } from "./resume-pure"
import type { Session } from "./types"

export function useResumeAll(t: (k: Copy) => string, setSessions: (rows: Session[]) => void) {
  // Resume all: which group asks to confirm, which one runs, each row's state and the live job ids.
  const [askAll, setAskAll] = useState<string | null>(null)
  const [runGroup, setRunGroup] = useState<string | null>(null)
  const [runs, setRuns] = useState<Record<string, RunState>>({})
  const jobs = useRef(new Map<string, string>())
  const cancelled = useRef(false)

  const setRun = (id: string, r: RunState | null) =>
    setRuns((all) => {
      const { [id]: _, ...rest } = all
      return r ? { ...rest, [id]: r } : rest
    })

  const resumeAll = async (group: string, rows: Session[]) => {
    setAskAll(null)
    setRunGroup(group)
    cancelled.current = false
    setRuns((all) => ({ ...all, ...Object.fromEntries(rows.map((s) => [s.id, { state: "queued" } as RunState])) }))
    const left = await runQueue(
      rows,
      CONCURRENCY,
      async (s) => {
        const jobId = crypto.randomUUID()
        jobs.current.set(s.id, jobId)
        setRun(s.id, { state: "running" })
        let failure: string | null = null
        try {
          await ask(
            RESUME_PROMPT,
            { jobId, session: s.id, driver: s.driver, repo: s.repo, department: s.department, title: s.title, taskId: s.task ?? null, sub: s.sub ?? null, block: s.block ?? null },
            (e) => {
              if (isFailure(e) && !failure) failure = e.kind === "error" || e.kind === "blocked" ? e.message : e.kind === "done" ? e.result || "failed" : "failed"
            },
          )
        } catch (err) {
          failure = failure ?? (err instanceof Error ? err.message : String(err))
        }
        jobs.current.delete(s.id)
        setRun(s.id, cancelled.current && failure ? null : failure ? { state: "failed", error: failure } : { state: "done" })
      },
      () => cancelled.current,
    )
    for (const s of left) setRun(s.id, null)
    setRunGroup(null)
    void listSessions().then(setSessions).catch(() => {})
  }

  const stopAll = () => {
    cancelled.current = true
    for (const jobId of jobs.current.values()) void stop(jobId).catch(() => {})
  }

  const status = (id: string): React.ReactNode => {
    const r = runs[id]
    if (!r) return undefined
    const label = t(COPY[r.state === "queued" ? "queued" : r.state === "running" ? "running" : r.state === "done" ? "done" : "failed"])
    return (
      <span role="status" title={r.error ?? label} aria-label={label} className="relative z-10 flex size-8 shrink-0 items-center justify-center">
        {r.state === "running" && <Loader2 className="text-muted-foreground size-4 animate-spin" aria-hidden />}
        {r.state === "queued" && <span aria-hidden className="bg-muted-foreground/40 size-2 rounded-full" />}
        {r.state === "done" && <CheckIcon className="size-4 text-emerald-600" aria-hidden />}
        {r.state === "failed" && <XIcon className="text-destructive size-4" aria-hidden />}
      </span>
    )
  }

  return { askAll, setAskAll, runGroup, resumeAll, stopAll, status }
}
