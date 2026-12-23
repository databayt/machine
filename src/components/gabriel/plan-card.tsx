"use client"

// Jibril's plan for a chat, in place under the answer (local UI: nothing here is a message to any agent).
// Planning runs a model and can take minutes → the preview (steps, order, who each waits for) → Accept and run, Open issues
// only, or Cancel. Nothing is opened before a press. After it: the steps and their run (plan-run.tsx).
import { useEffect, useRef, useState } from "react"

import { forget, shared } from "@/lib/once"
import { tr } from "../chat/config"
import { gabrielOpen, gabrielPlan, gabrielRevise, gabrielRun, type PlanOpened, type PlanPreview, type PlanStep, type StepEdit } from "./actions"
import { copy } from "./config"
import { PlanRunView, useRunLimit } from "./plan-run"
import { agentName, laneLabel } from "./pure"
import { runCopy } from "./run-config"
import { StepEditor } from "./step-edit"

const quiet = "shrink-0 whitespace-nowrap text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
/** The planner takes 1 to 4000 characters. */
const MAX_ASK = 4000
/** A preview is one model run of a few minutes: leaving the card and coming back does not pay for it again. */
const KEEP_MS = 30 * 60_000

/** Plans opened since the app started: a chat that is left and opened again shows its run, and does not plan the ask anew. */
const OPENED = new Map<string, { plan: PlanPreview; opened: PlanOpened }>()

type Phase =
  | { kind: "planning" }
  | { kind: "preview"; plan: PlanPreview }
  | { kind: "opening"; plan: PlanPreview }
  | { kind: "opened"; plan: PlanPreview; opened: PlanOpened; notRun: string | null }
  | { kind: "error"; message: string; retry: "plan" | { plan: PlanPreview } }

const message = (e: unknown) => String(e instanceof Error ? e.message : e)

export function PlanCard({
  ask,
  repo,
  lang,
  onCancel,
  onPick,
  facts,
}: {
  ask: string
  repo: string | null
  lang: "en" | "ar"
  /** What the chat door learned before the plan: shown above the steps, so what they rest on can be checked. */
  facts?: readonly string[]
  onCancel?: () => void
  /** The ask is already an issue: a step is a button that hands itself over, and nothing can be opened (it would file the issue twice). */
  onPick?: (step: PlanStep) => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [phase, setPhase] = useState<Phase>({ kind: "planning" })
  const [attempt, setAttempt] = useState(0)
  // How far Accept may go, as the chat's mode stands now.
  const limit = useRunLimit()
  // Development runs effects twice: one plan (one model run) per attempt, whoever listens.
  const job = useRef<{ attempt: number; promise: Promise<PlanPreview> } | null>(null)

  // The step being changed, and what kun said against the change.
  const [editing, setEditing] = useState<{ n: number; busy: boolean; error: string | null } | null>(null)

  const openedKey = `${repo ?? ""}:${ask.trim()}`
  useEffect(() => {
    const before = onPick ? undefined : OPENED.get(openedKey)
    if (before) return setPhase({ kind: "opened", ...before, notRun: null })
    if (job.current?.attempt !== attempt) {
      const text = ask.trim().slice(0, MAX_ASK)
      const key = `gabriel_split:${repo ?? ""}:${text}`
      if (attempt > 0) forget(key)
      job.current = { attempt, promise: onPick ? shared(key, KEEP_MS, () => gabrielPlan(text, repo)) : gabrielPlan(text, repo) }
    }
    let live = true
    setPhase({ kind: "planning" })
    job.current.promise
      .then((plan) => {
        if (!live) return
        if (!plan.id || plan.errors.length > 0) setPhase({ kind: "error", message: plan.errors.join(" · ") || t(copy.refused), retry: "plan" })
        else setPhase({ kind: "preview", plan })
      })
      .catch((e) => live && setPhase({ kind: "error", message: message(e), retry: "plan" }))
    return () => {
      live = false
    }
    // The strings never change the plan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, repo, attempt])

  const change = async (plan: PlanPreview, edit: StepEdit) => {
    setEditing({ n: edit.n, busy: true, error: null })
    try {
      const next = await gabrielRevise(plan.id, [edit])
      if (!next.id) return setEditing({ n: edit.n, busy: false, error: next.errors.join(" · ") || t(copy.refused) })
      setPhase({ kind: "preview", plan: next })
      setEditing(null)
    } catch (e) {
      setEditing({ n: edit.n, busy: false, error: message(e) })
    }
  }

  const open = async (plan: PlanPreview, run = false) => {
    setPhase({ kind: "opening", plan })
    try {
      const opened = await gabrielOpen(plan.id)
      OPENED.set(openedKey, { plan, opened })
      // The issues are open whatever happens next: a run that cannot start says so under them.
      const notRun = run ? await gabrielRun(opened.parent, limit !== "all").then(() => null, message) : null
      setPhase({ kind: "opened", plan, opened, notRun })
    } catch (e) {
      setPhase({ kind: "error", message: message(e), retry: { plan } })
    }
  }

  if (phase.kind === "planning") return <p className="text-sm text-muted-foreground">{t(copy.planning)}</p>

  if (phase.kind === "error")
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        <span className="min-w-0 text-sm text-muted-foreground">
          <bdi>{phase.message}</bdi>
        </span>
        <button type="button" className={quiet} onClick={() => (phase.retry === "plan" ? setAttempt((n) => n + 1) : void open(phase.retry.plan))}>
          {t(copy.retry)}
        </button>
        {onCancel && (
          <button type="button" className={quiet} onClick={onCancel}>
            {t(copy.cancel)}
          </button>
        )}
      </div>
    )

  const { plan } = phase
  if (phase.kind === "opened") return <PlanRunView plan={plan} opened={phase.opened} notRun={phase.notRun} isAr={isAr} />

  // preview (or opening, the same list with the buttons held)
  const opening = phase.kind === "opening"
  const order = plan.order.length ? plan.order.map((i) => plan.steps[i]).filter(Boolean) : plan.steps
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {!!facts?.length && (
        <p className="text-xs text-muted-foreground">
          {t(copy.known)}: <bdi>{facts.join(isAr ? "، " : ", ")}</bdi>
        </p>
      )}
      <ol className="flex flex-col gap-2">
        {order.map((s) => (
          <li key={s.n} className="flex min-w-0 flex-col">
            {editing?.n === s.n ? (
              <>
                <StepEditor step={s} only={plan.steps.length < 2} busy={editing.busy} isAr={isAr} onSave={(e) => void change(plan, e)} onClose={() => setEditing(null)} />
                {editing.error && (
                  <p role="alert" className="text-xs text-muted-foreground">
                    <bdi>{editing.error}</bdi>
                  </p>
                )}
              </>
            ) : onPick ? (
              <button type="button" className="text-start text-base outline-none focus-visible:underline focus-visible:underline-offset-4" onClick={() => onPick(s)}>
                {s.n}. <bdi>{s.title}</bdi>
              </button>
            ) : (
              <span className="text-sm">
                {s.n}. <bdi>{s.title}</bdi>
              </span>
            )}
            <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
              <bdi>
                {s.dept}
                {s.sub ? `/${s.sub}` : ""} · {laneLabel(s.lane, isAr)}
                {s.agent ? ` · ${agentName(s.agent)}` : ""}
                {s.formula ? ` · ${s.formula}` : ""}
                {s.tool ? ` · ${s.tool}` : ""}
              </bdi>
              {s.toolNote && <bdi>{s.toolNote}</bdi>}
              {s.deps.length > 0 && (
                <span>
                  {t(copy.after)} {s.deps.join(", ")}
                </span>
              )}
              {s.needsOwner && <span className="text-destructive/70">{t(copy.needsYes)}</span>}
              {!onPick && !opening && !editing && (
                <button type="button" className="transition-colors hover:text-foreground" onClick={() => setEditing({ n: s.n, busy: false, error: null })}>
                  {t(copy.edit)}
                </button>
              )}
            </span>
            {s.acceptance && (
              <span className="text-xs text-muted-foreground">
                <bdi>{s.acceptance}</bdi>
              </span>
            )}
          </li>
        ))}
      </ol>
      <div className="flex items-center gap-4">
        {!onPick && (
          <>
            {limit !== "open" && (
              <button type="button" className={`${quiet} font-medium text-foreground`} disabled={opening || !!editing} onClick={() => void open(plan, true)}>
                {t(opening ? copy.opening : runCopy.acceptRun)}
              </button>
            )}
            <button type="button" className={quiet} disabled={opening || !!editing} onClick={() => void open(plan)}>
              {t(opening && limit === "open" ? copy.opening : runCopy.openOnly)}
            </button>
          </>
        )}
        <button type="button" className={quiet} disabled={opening} onClick={onCancel}>
          {t(copy.cancel)}
        </button>
      </div>
      {!onPick && <p className="text-xs text-muted-foreground">{t(runCopy.note[limit])}</p>}
    </div>
  )
}
