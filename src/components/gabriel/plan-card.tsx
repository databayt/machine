"use client"

// Jibril's plan for a chat, in place under the answer (local UI: nothing here is a message to any agent).
// Planning runs a model and can take minutes → the preview (steps, order, who each waits for) → quiet Open
// or Cancel. Nothing is opened before Open is pressed. After it: the parent issue, the step refs, and a
// Refresh that reads each child's state.
import { useEffect, useRef, useState } from "react"

import { forget, shared } from "@/lib/once"
import { tr } from "../chat/config"
import { openExternal } from "../brainstorm/actions"
import { gabrielOpen, gabrielPlan, gabrielStatus, type PlanOpened, type PlanPreview, type PlanStatus, type PlanStep } from "./actions"
import { copy } from "./config"
import { stateLabel } from "./pure"

const quiet = "shrink-0 whitespace-nowrap text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
/** The planner takes 1 to 4000 characters. */
const MAX_ASK = 4000
/** A preview is one model run of a few minutes: leaving the card and coming back does not pay for it again. */
const KEEP_MS = 30 * 60_000

type Phase =
  | { kind: "planning" }
  | { kind: "preview"; plan: PlanPreview }
  | { kind: "opening"; plan: PlanPreview }
  | { kind: "opened"; plan: PlanPreview; opened: PlanOpened }
  | { kind: "error"; message: string; retry: "plan" | { plan: PlanPreview } }

const message = (e: unknown) => String(e instanceof Error ? e.message : e)

export function PlanCard({
  ask,
  repo,
  lang,
  onCancel,
  onPick,
}: {
  ask: string
  repo: string | null
  lang: "en" | "ar"
  onCancel?: () => void
  /** The ask is already an issue: a step is a button that hands itself over, and nothing can be opened (it would file the issue twice). */
  onPick?: (step: PlanStep) => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [phase, setPhase] = useState<Phase>({ kind: "planning" })
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<PlanStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [statusError, setStatusError] = useState(false)
  // Development runs effects twice: one plan (one model run) per attempt, whoever listens.
  const job = useRef<{ attempt: number; promise: Promise<PlanPreview> } | null>(null)

  useEffect(() => {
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

  const open = async (plan: PlanPreview) => {
    setPhase({ kind: "opening", plan })
    try {
      const opened = await gabrielOpen(plan.id)
      setPhase({ kind: "opened", plan, opened })
    } catch (e) {
      setPhase({ kind: "error", message: message(e), retry: { plan } })
    }
  }

  const refresh = async (parent: string) => {
    setBusy(true)
    setStatusError(false)
    try {
      setStatus(await gabrielStatus(parent))
    } catch {
      setStatusError(true)
    } finally {
      setBusy(false)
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
  if (phase.kind === "opened") {
    const { opened } = phase
    const title = (n: number) => plan.steps.find((s) => s.n === n)?.title ?? ""
    return (
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-sm">
            {t(copy.opened)}{" "}
            <button type="button" className="transition-colors hover:text-foreground" onClick={() => void openExternal(opened.url)}>
              <bdi dir="ltr">{opened.parent}</bdi>
            </button>
          </span>
          <button type="button" className={quiet} disabled={busy} onClick={() => void refresh(opened.parent)}>
            {t(busy ? copy.refreshing : copy.refresh)}
          </button>
          {status && (
            <span className="text-sm text-muted-foreground">
              {status.closed}/{status.total} {t(copy.progress)}
            </span>
          )}
        </div>
        {statusError && <p className="text-xs text-muted-foreground">{t(copy.refused)}</p>}
        <ol className="flex flex-col gap-1">
          {opened.steps.map((s) => {
            const child = status?.children.find((c) => c.ref === s.ref)
            return (
              <li key={s.n} className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
                <span className="text-muted-foreground">{s.n}.</span>
                <bdi dir="ltr" className="text-muted-foreground">
                  {s.ref}
                </bdi>
                <span className="min-w-0">
                  <bdi>{child?.title ?? title(s.n)}</bdi>
                </span>
                {child && <span className="text-xs text-muted-foreground">{stateLabel(child.state, isAr)}</span>}
                {child && child.blockedBy.length > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {t(copy.blockedBy)} <bdi dir="ltr">{child.blockedBy.join(", ")}</bdi>
                  </span>
                )}
                {s.needsOwner && !child && <span className="text-xs text-muted-foreground">{t(copy.needsYes)}</span>}
              </li>
            )
          })}
        </ol>
      </div>
    )
  }

  // preview (or opening, the same list with the buttons held)
  const opening = phase.kind === "opening"
  const order = plan.order.length ? plan.order.map((i) => plan.steps[i]).filter(Boolean) : plan.steps
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ol className="flex flex-col gap-2">
        {order.map((s) => (
          <li key={s.n} className="flex min-w-0 flex-col">
            {onPick ? (
              <button type="button" className="text-start text-base outline-none focus-visible:underline focus-visible:underline-offset-4" onClick={() => onPick(s)}>
                {s.n}. <bdi>{s.title}</bdi>
              </button>
            ) : (
              <span className="text-sm">
                {s.n}. <bdi>{s.title}</bdi>
              </span>
            )}
            <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
              <bdi dir="ltr">
                {s.dept}
                {s.sub ? `/${s.sub}` : ""} · {s.lane}
              </bdi>
              {s.deps.length > 0 && (
                <span>
                  {t(copy.after)} {s.deps.join(", ")}
                </span>
              )}
              {s.needsOwner && <span className="text-destructive/70">{t(copy.needsYes)}</span>}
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
          <button type="button" className={quiet} disabled={opening} onClick={() => void open(plan)}>
            {t(opening ? copy.opening : copy.open)}
          </button>
        )}
        <button type="button" className={quiet} disabled={opening} onClick={onCancel}>
          {t(copy.cancel)}
        </button>
      </div>
    </div>
  )
}
