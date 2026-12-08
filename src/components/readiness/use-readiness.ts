"use client"

// readiness — the one hook behind the install wizard's three screens: the catalog view, live step
// statuses from run events, and every action (check, complete, maintain, fix, heal, uninstall).
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { useInMachine } from "../shell/content"
import { useTerminalFix } from "../terminal/use-fix"
import {
  healWithAgent,
  readinessCancel,
  readinessDoctor,
  readinessDoctorFix,
  readinessFix,
  readinessRun,
  readinessState,
  readinessUninstall,
} from "./actions"
import type { Event as DriverEvent } from "../driver/types"
import { wizard } from "./config"
import type { ReadinessView, RunEvent, Stage, StepStatus, StepView } from "./types"

export type Running = "check" | "complete" | "maintain" | "fix" | "heal" | "uninstall" | "doctor" | "doctorFix"

type Live = Record<string, { status: StepStatus; detail: string }>

export const PASSING: StepStatus[] = ["pass", "fixed", "updated"]
const NEEDS_WORK: StepStatus[] = ["fail", "blocked", "human"]

export const isPassing = (s: StepStatus) => PASSING.includes(s)
export const needsWork = (s: StepStatus) => NEEDS_WORK.includes(s)

/** The catalog's stages in order, plus any stage a step names that the catalog list does not. */
export function stageList(view: ReadinessView | null): Stage[] {
  if (!view) return []
  const order = view.stages.map((s) => s.id)
  const extra = [...new Set(view.steps.map((s) => s.stage))].filter((s) => !order.includes(s))
  return [...view.stages, ...extra.map((id) => ({ id, title: null }))].filter((s) => view.steps.some((x) => x.stage === s.id))
}

/** Steps that still need something, in a stage, as of the given (merged) steps. */
export function stageNeedsWork(steps: StepView[], removed: string[], stageId: string): boolean {
  return steps.some((s) => s.stage === stageId && !removed.includes(s.id) && needsWork(s.status))
}

export function useReadiness(isAr: boolean) {
  const openFix = useTerminalFix()
  const inApp = useInMachine()
  const [view, setView] = useState<ReadinessView | null>(null)
  const [live, setLive] = useState<Live>({})
  const [percent, setPercent] = useState<number | null>(null)
  const [own, setRunning] = useState<Running | null>(null)
  const [ownProgress, setProgress] = useState<string | null>(null)
  // The launch doctor running by itself holds the one-run lock: the page shows it as a run, never a Busy error.
  const [bgDoctor, setBgDoctor] = useState(false)
  const [bgProgress, setBgProgress] = useState<string | null>(null)
  const running: Running | null = own ?? (bgDoctor ? "doctor" : null)
  const progress = ownProgress ?? (bgDoctor ? bgProgress : null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [agentText, setAgentText] = useState("")
  const [log, setLog] = useState<{ id: string | null; text: string }[]>([])
  const mounted = useRef(true)

  const load = useCallback(async (): Promise<ReadinessView | null> => {
    const v = await readinessState()
    if (!mounted.current || !v) return null
    setView(v)
    setPercent(v.percent)
    setBgDoctor(v.doctorRunning)
    return v
  }, [])

  useEffect(() => {
    mounted.current = true
    if (inApp) load().catch((e) => setError(String(e)))
    return () => {
      mounted.current = false
    }
  }, [inApp, load])

  // The automatic doctor (launch, update) streams its steps and ends with the verdict: follow both.
  useEffect(() => {
    if (!inApp) return
    let offs: Array<() => void> = []
    let live = true
    import("@tauri-apps/api/event")
      .then(async (m) => [
        await m.listen<RunEvent>("readiness:event", (e) => {
          const ev = e.payload
          if (ev.type === "step") setLive((l) => ({ ...l, [ev.id]: { status: ev.status, detail: ev.detail } }))
          else if (ev.type === "progress") setBgProgress(ev.label)
          else if (ev.type === "start") setBgProgress(`${ev.mode} · ${ev.total}`)
        }),
        await m.listen<{ phase: string }>("readiness:doctor", (e) => {
          if (e.payload.phase === "start") {
            setBgProgress(null)
            setBgDoctor(true)
          } else {
            setBgDoctor(false)
            setBgProgress(null)
            setLive({})
            void load()
          }
        }),
        await m.listen("readiness:gate", () => {
          setLive({})
          void load()
        }),
      ])
      .then((fs) => (live ? (offs = fs) : fs.forEach((f) => f())))
      .catch(() => {})
    return () => {
      live = false
      offs.forEach((f) => f())
    }
  }, [inApp, load])

  // The first-run auto action (complete, then the agent) shows as a heal in progress.
  const [auto, setAuto] = useState(false)
  useEffect(() => {
    if (!inApp) return
    let offs: Array<() => void> = []
    let alive = true
    import("@tauri-apps/api/event")
      .then(async (m) => [
        await m.listen<{ phase: string }>("readiness:autoheal", (e) => {
          if (e.payload.phase === "start") {
            setAuto(true)
            setRunning("heal")
            setError(null)
            setAgentText("")
          } else {
            setAuto(false)
            setRunning(null)
            setLive({})
            void load()
          }
        }),
        await m.listen<DriverEvent>("readiness:heal-event", (e) => {
          if (e.payload.kind === "text") setAgentText((t) => t + (e.payload as { text: string }).text)
        }),
      ])
      .then((fs) => (alive ? (offs = fs) : fs.forEach((f) => f())))
      .catch(() => {})
    return () => {
      alive = false
      offs.forEach((f) => f())
    }
  }, [inApp, load])

  const onEvent = useCallback((e: RunEvent) => {
    if (e.type === "step") {
      setLive((l) => ({ ...l, [e.id]: { status: e.status, detail: e.detail } }))
      setLog((l) => [...l, { id: e.id, text: `${e.status}${e.detail ? ` · ${e.detail}` : ""}` }].slice(-200))
    } else if (e.type === "progress") setProgress(e.label)
    else if (e.type === "start") setProgress(`${e.mode} · ${e.total}`)
    // No `done` percent: the number comes from the step states after the run (`load`), the same as the gate list.
    else if (e.type === "log") setLog((l) => [...l, { id: null, text: e.line }].slice(-200))
    else if (e.type === "error") setError(e.message)
  }, [])

  /** Wraps one action: busy flag, fresh errors, a reload after, and the sidebar nudge. */
  const guarded = useCallback(
    async <T,>(kind: Running, fn: () => Promise<T>): Promise<T | null> => {
      setRunning(kind)
      setError(null)
      setNotice(null)
      setLog([])
      try {
        const out = await fn()
        await load()
        setLive({})
        return out
      } catch (e) {
        setError(String(e))
        setLive({})
        return null
      } finally {
        setRunning(null)
        setProgress(null)
        window.dispatchEvent(new Event("kun:readiness"))
      }
    },
    [load],
  )

  const run = useCallback(
    (mode: "check" | "complete" | "maintain", only?: string[]) => guarded(mode, () => readinessRun(mode, onEvent, only)),
    [guarded, onEvent],
  )

  /** The doctor: re-check only the gate steps. */
  const doctor = useCallback(() => guarded("doctor", () => readinessDoctor(onEvent)), [guarded, onEvent])

  /** The doctor's automatic fixes for the failing gate steps. */
  const doctorFix = useCallback(() => guarded("doctorFix", () => readinessDoctorFix(onEvent)), [guarded, onEvent])

  /**
   * Fix everything, one button that escalates: install what is missing, then the doctor's own fixes for
   * the gate, then an agent for whatever still fails. Steps that need the person stay for "Your turn".
   * A cancelled install stops the chain.
   */
  const fixAll = useCallback(
    () =>
      guarded("complete", async () => {
        const say = (k: { en: string; ar: string }) => setProgress(isAr ? k.ar : k.en)
        setAgentText("")
        say(wizard.phaseInstall)
        const out = await readinessRun("complete", onEvent)
        if (out.cancelled) return
        let v = await readinessState()
        if (v?.gate && v.gate.failing.length > 0) {
          setRunning("doctorFix")
          say(wizard.phaseDoctor)
          await readinessDoctorFix(onEvent)
          v = await readinessState()
        }
        const removed = v?.removed ?? []
        const left = (v?.steps ?? []).filter((s) => !removed.includes(s.id) && (s.status === "fail" || s.status === "blocked")).map((s) => s.id)
        if (left.length === 0) return
        setRunning("heal")
        say(wizard.phaseAgent)
        await healWithAgent(left, (e) => {
          if (e.kind === "text") setAgentText((t) => t + e.text)
          else if (e.kind === "error") setError(e.message)
        })
      }),
    [guarded, onEvent, isAr],
  )

  /** Check: every step, then the doctor's verdict on the gate, so the number and the list agree. */
  const checkAll = useCallback(
    () =>
      guarded("check", async () => {
        setProgress(isAr ? wizard.phaseCheck.ar : wizard.phaseCheck.en)
        const out = await readinessRun("check", onEvent)
        if (!out.cancelled) {
          setRunning("doctor")
          await readinessDoctor(onEvent)
        }
      }),
    [guarded, onEvent, isAr],
  )

  const fix = useCallback(
    (id: string) =>
      guarded("fix", async () => {
        setLive((l) => ({ ...l, [id]: { status: "fixing", detail: "" } }))
        const out = await readinessFix(id, onEvent)
        // A terminal fix comes back as its line: it runs in the app's own Terminal tab, which opens.
        if (out.command) await openFix("fix", id)
        else if (out.message) setNotice(out.message)
        return out
      }),
    [guarded, onEvent, openFix],
  )

  /** Installs a step the person removed: clear the opt-out through a run, then fall back to its fix. */
  const installRemoved = useCallback(
    (id: string) =>
      guarded("complete", async () => {
        await readinessRun("complete", onEvent, [id])
        const v = await readinessState()
        const s = v?.steps.find((x) => x.id === id)
        if (s && !isPassing(s.status) && s.fix && s.fix.kind !== "auto") {
          const out = await readinessFix(id, onEvent)
          if (out.command) await openFix("fix", id)
          else if (out.message) setNotice(out.message)
        }
      }),
    [guarded, onEvent, openFix],
  )

  /** The one action a step's button does: install (or sign in, open, ask) or update. */
  const act = useCallback(
    (step: StepView) => {
      if (view?.removed.includes(step.id)) return installRemoved(step.id)
      if (step.status === "update-available") return run("maintain", [step.id])
      return fix(step.id)
    },
    [view, installRemoved, run, fix],
  )

  const heal = useCallback(
    (ids: string[]) =>
      guarded("heal", async () => {
        setAgentText("")
        await healWithAgent(ids, (e) => {
          if (e.kind === "text") setAgentText((s) => s + e.text)
          else if (e.kind === "error") setError(e.message)
        })
      }),
    [guarded],
  )

  const uninstall = useCallback(
    (id: string) =>
      guarded("uninstall", async () => {
        const out = await readinessUninstall([id], onEvent)
        const bad = [...out.blocked, ...out.failed].map((n) => `${n.id}: ${n.detail}`)
        if (bad.length) setError(bad.join("\n"))
        else if (out.handoff.length) {
          await openFix("uninstall", id)
          setNotice(isAr ? wizard.terminalOpen.ar : wizard.terminalOpen.en)
        } else if (out.cancelled) setNotice(isAr ? wizard.cancelled.ar : wizard.cancelled.en)
        else if (out.removed.length) setNotice(isAr ? wizard.removedOk.ar : wizard.removedOk.en)
        return out
      }),
    [guarded, onEvent, isAr, openFix],
  )

  const cancel = useCallback(() => readinessCancel().catch(() => false), [])

  /** The view's steps with live run statuses laid over them. */
  const steps = useMemo<StepView[]>(
    () => (view?.steps ?? []).map((s) => (live[s.id] ? { ...s, status: live[s.id].status, detail: live[s.id].detail || s.detail } : s)),
    [view, live],
  )

  return {
    inApp,
    view,
    steps,
    removed: view?.removed ?? [],
    percent,
    running,
    // Only a run the person (or the first-run setup) started blocks the buttons. The launch doctor does not: pressing
    // one stops the doctor and starts the person's action (`acquire_person` in rust.rs).
    busy: own !== null,
    auto,
    progress,
    error,
    notice,
    agentText,
    log,
    load,
    run,
    doctor,
    doctorFix,
    fixAll,
    checkAll,
    fix,
    act,
    heal,
    uninstall,
    cancel,
  }
}

export type Readiness = ReturnType<typeof useReadiness>
