"use client"

// readiness — the Tauri events behind the hook: the launch doctor streaming its steps and verdict, and the
// first-run auto action (complete, then the agent). Called from useReadiness at the same place its two
// effects sat, so the hook order is unchanged.
import { useEffect, useState, type Dispatch, type SetStateAction } from "react"

import type { Event as DriverEvent } from "../driver/types"
import type { Running } from "./use-readiness"
import type { ReadinessView, RunEvent, StepStatus } from "./types"

export type LiveSteps = Record<string, { status: StepStatus; detail: string }>

interface Args {
  inApp: boolean | null
  load: () => Promise<ReadinessView | null>
  setLive: Dispatch<SetStateAction<LiveSteps>>
  setBgProgress: Dispatch<SetStateAction<string | null>>
  setBgDoctor: Dispatch<SetStateAction<boolean>>
  setRunning: Dispatch<SetStateAction<Running | null>>
  setError: Dispatch<SetStateAction<string | null>>
  setAgentText: Dispatch<SetStateAction<string>>
}

/** Follows the doctor and the auto-heal events; returns whether the first-run auto action is running. */
export function useReadinessEvents({ inApp, load, setLive, setBgProgress, setBgDoctor, setRunning, setError, setAgentText }: Args): boolean {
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

  return auto
}
