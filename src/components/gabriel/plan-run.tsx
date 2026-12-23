"use client"

// Jibril's plan once its issues are open: the steps with where each stands, and the run that does them. Rust owns the run
// (runner.rs) and says every change of it, so nothing is asked twice; the chat may be closed and opened again.
import { useCallback, useEffect, useRef, useState } from "react"

import { onFresh } from "@/lib/fresh"
import { tr } from "../chat/config"
import { chatMode, modeStart, onChatMode } from "../chat/permission-mode"
import { openExternal } from "../brainstorm/actions"
import { gabrielRun, gabrielRunState, gabrielStatus, gabrielStop, type PlanOpened, type PlanPreview, type PlanRun, type PlanStatus } from "./actions"
import { copy } from "./config"
import { sayEnded, wasJoined } from "./ended"
import { agentName, stateLabel } from "./pure"
import { runCopy } from "./run-config"
import { canRun, limitOf, type RunLimit, runLabel, runLine, stepState } from "./run-pure"

const quiet = "shrink-0 whitespace-nowrap text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
/** Rust sends the run with every change: a step that starts or ends. */
const RUN_EVENT = "gabriel://run"

/** How far a run may go now: the chat's mode, else the one Settings starts a chat in. */
const limitNow = async (): Promise<RunLimit> => limitOf(chatMode() ?? (await modeStart()).mode)

/** The same, as the mode changes. Nothing may run until it is known. */
export function useRunLimit(): RunLimit {
  const [limit, setLimit] = useState<RunLimit>("open")
  useEffect(() => {
    let live = true
    const read = () => void limitNow().then((l) => live && setLimit(l))
    read()
    const off = onChatMode(read)
    return () => {
      live = false
      off()
    }
  }, [])
  return limit
}

export function PlanRunView({ plan, opened, notRun, isAr }: { plan: PlanPreview; opened: PlanOpened; notRun: string | null; isAr: boolean }) {
  const t = tr(isAr)
  const { parent } = opened
  const limit = useRunLimit()
  const [run, setRun] = useState<PlanRun | null>(null)
  const [status, setStatus] = useState<PlanStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(notRun)

  const refresh = useCallback(async () => {
    setBusy(true)
    try {
      setStatus(await gabrielStatus(parent))
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }, [parent])

  const running = run?.state === "running"
  useEffect(() => {
    let live = true
    // Listening first: what is read once below is older than anything the event brings after it.
    let heard = false
    const off = onFresh<PlanRun>(RUN_EVENT, (r) => {
      if (!live || r.parent !== parent) return
      heard = true
      setRun(r)
    })
    void gabrielRunState(parent).then((r) => live && !heard && r && setRun(r)).catch(() => {})
    return () => {
      live = false
      off()
    }
  }, [parent])

  // GitHub is read again only when the run moved to another step or stopped.
  const at = run && `${run.state} ${run.step?.ref ?? ""} ${run.steps.map((s) => s.ref).join(" ")}`
  const seen = useRef<string | null>(null)
  useEffect(() => {
    if (!at || seen.current === at) return
    seen.current = at
    void refresh()
  }, [at, refresh])

  const act = async (what: () => Promise<PlanRun | null>) => {
    setError(null)
    try {
      const next = await what()
      if (next) setRun(next)
    } catch (e) {
      setError(String(e))
    }
  }
  const start = () => act(() => gabrielRun(parent, limit !== "all"))

  const done = !!status && status.total > 0 && status.closed === status.total
  // Every step has run: its answers become one in the chat, once. A run that ended early is joined on a press.
  const over = run?.state === "done"
  const ask = plan.ask
  useEffect(() => {
    if (over && !wasJoined(parent)) sayEnded({ parent, ask, auto: true })
  }, [over, parent, ask])
  const line = run && runLine(done ? { ...run, state: "done" } : run, isAr)
  const title = (n: number) => plan.steps.find((s) => s.n === n)?.title ?? ""
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="text-sm">
          {t(copy.opened)}{" "}
          <button type="button" className="transition-colors hover:text-foreground" onClick={() => void openExternal(opened.url)}>
            <bdi dir="ltr">{parent}</bdi>
          </button>
        </span>
        {status && (
          <span className="text-sm text-muted-foreground">
            {status.closed}/{status.total} {t(copy.progress)}
          </span>
        )}
        {running ? (
          <button type="button" className={quiet} onClick={() => void act(() => gabrielStop(parent))}>
            {t(runCopy.stop)}
          </button>
        ) : (
          <>
            {!done && canRun(run, limit) && (
              <button type="button" className={quiet} onClick={() => void start()}>
                {t(runLabel(run))}
              </button>
            )}
            {!done && run?.state === "busy" && (
              <button type="button" className={quiet} onClick={() => void act(() => gabrielStop(parent))}>
                {t(runCopy.free)}
              </button>
            )}
            {run && !!status?.children.some((c) => c.state === "closed" || c.state === "review") && (
              <button type="button" className={quiet} onClick={() => sayEnded({ parent, ask })}>
                {t(runCopy.join)}
              </button>
            )}
            <button type="button" className={quiet} disabled={busy} onClick={() => (setError(null), void refresh())}>
              {t(busy ? copy.refreshing : copy.refresh)}
            </button>
          </>
        )}
      </div>
      {line && (
        <p role="status" className="text-xs text-muted-foreground">
          {line.text}
          {line.detail && (
            <>
              {" "}
              <bdi>{line.detail}</bdi>
            </>
          )}
        </p>
      )}
      {error && (
        <p className="text-xs text-muted-foreground">
          <bdi>{error}</bdi>
        </p>
      )}
      <ol className="flex flex-col gap-1">
        {opened.steps.map((s) => {
          const child = status?.children.find((c) => c.ref === s.ref)
          const state = stepState(s.ref, child?.state ?? null, run)
          const planned = plan.steps.find((x) => x.n === s.n)
          const lane = [child?.lane ?? planned?.lane, planned?.tool, planned?.agent && agentName(planned.agent)].filter(Boolean).join(" · ")
          return (
            <li key={s.n} className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
              <span className="text-muted-foreground">{s.n}.</span>
              <bdi dir="ltr" className="text-muted-foreground">
                {s.ref}
              </bdi>
              <span className="min-w-0">
                <bdi>{child?.title ?? title(s.n)}</bdi>
              </span>
              {lane && (
                <bdi dir="ltr" className="text-xs text-muted-foreground">
                  {lane}
                </bdi>
              )}
              {state && <span className="text-xs text-muted-foreground">{stateLabel(state, isAr)}</span>}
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
