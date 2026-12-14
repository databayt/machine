"use client"

// setup — the "Fix everything" run, kept outside any screen so it goes on when the person leaves the chat and
// is still there when they come back. One escalation: install what is missing, then the doctor's own fixes for
// the gate, then an agent for whatever still fails. Steps that need the person stay for "Your turn".
import { useSyncExternalStore } from "react"

import { healWithAgent, readinessCancel, readinessDoctorFix, readinessRun, readinessState } from "./actions"
import { fixReduce, idleFix, isRunning, type FixEvent, type FixState } from "./fix-pure"
import type { RunEvent } from "./types"

let state: FixState = idleFix
let stopped = false
const subs = new Set<() => void>()

function dispatch(e: FixEvent) {
  state = fixReduce(state, e)
  for (const f of subs) f()
}

const onEvent = (e: RunEvent) => {
  if (e.type === "step") dispatch({ type: "step", id: e.id, status: e.status, detail: e.detail })
  else if (e.type === "progress") dispatch({ type: "progress", label: e.label })
  else if (e.type === "error") dispatch({ type: "error", message: e.message })
}

async function chain() {
  const out = await readinessRun("complete", onEvent)
  if (stopped || out.cancelled) return "stopped" as const
  let v = await readinessState()
  if (v?.gate && v.gate.failing.length > 0) {
    dispatch({ type: "phase", phase: "doctor" })
    await readinessDoctorFix(onEvent)
    if (stopped) return "stopped" as const
    v = await readinessState()
  }
  const removed = v?.removed ?? []
  const left = (v?.steps ?? []).filter((s) => !removed.includes(s.id) && (s.status === "fail" || s.status === "blocked")).map((s) => s.id)
  if (left.length > 0) {
    dispatch({ type: "phase", phase: "agent" })
    await healWithAgent(left, (e) => {
      if (e.kind === "text") dispatch({ type: "agent", text: e.text })
      else if (e.kind === "error") dispatch({ type: "error", message: e.message })
    })
  }
  if (stopped) return "stopped" as const
  // The run held the lock, so nothing the person finished meanwhile was checked, nor what the agent changed.
  v = await readinessState()
  const open = (v?.steps ?? []).filter((s) => !removed.includes(s.id) && (s.status === "fail" || s.status === "blocked" || s.status === "human")).map((s) => s.id)
  if (open.length > 0) await readinessRun("check", onEvent, open)
  return "done" as const
}

/** Starts the run; a second press while one goes does nothing. */
export function startFix(): void {
  if (isRunning(state.phase)) return
  stopped = false
  dispatch({ type: "begin" })
  chain()
    .then((phase) => dispatch({ type: "phase", phase }))
    .catch((e: unknown) => {
      dispatch({ type: "error", message: String(e) })
      dispatch({ type: "phase", phase: "failed" })
    })
    .finally(() => window.dispatchEvent(new Event("kun:readiness")))
}

export function stopFix(): void {
  stopped = true
  void readinessCancel().catch(() => false)
}

const subscribe = (f: () => void) => {
  subs.add(f)
  return () => void subs.delete(f)
}

export function useFix(): FixState {
  return useSyncExternalStore(subscribe, () => state, () => idleFix)
}
