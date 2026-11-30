// long — the pure half: which run belongs to a task, what to offer, what a run reads as, when to poll
// (no React, no IPC, so node can test it).
import { copy } from "./config.ts"
import type { LongList, LongRun } from "./types.ts"

/** The status is read this often, and only while it is worth it (see `shouldPoll`). */
export const POLL_MS = 20_000

const pick = (c: { en: string; ar: string }, isAr: boolean): string => (isAr ? c.ar : c.en)

/** The run for this task, when kun answered and has one. An unknown answer has none. */
export function runForTask(list: LongList | null | undefined, taskId: string | null | undefined): LongRun | null {
  if (!list || !list.available || !taskId) return null
  return list.runs.find((r) => r.parent === taskId) ?? null
}

/**
 * What the plan card offers for the task. "go" is the button; "run" is the run's own line; "none" is nothing at all
 * (an older kun, no gh, an unreadable answer, no task). Unknown is nothing.
 */
export function longOffer(list: LongList | null | undefined, taskId: string | null | undefined): "none" | "go" | "run" {
  if (!list || !list.available || !taskId) return "none"
  return runForTask(list, taskId) ? "run" : "go"
}

/** Poll only when the view is visible and a run exists or one was just started. Never in the background. */
export function shouldPoll(input: { visible: boolean; hasRun: boolean; justStarted: boolean }): boolean {
  return input.visible && (input.hasRun || input.justStarted)
}

export type RunState = "running" | "paused" | "finished" | "stopped"

/** A paused run says paused even if its loop is still winding down; running says running; all steps done is finished. */
export function runState(r: Pick<LongRun, "running" | "paused" | "done" | "total">): RunState {
  if (r.paused) return "paused"
  if (r.running) return "running"
  if (r.total > 0 && r.done >= r.total) return "finished"
  return "stopped"
}

/** Stop is offered while it runs; Resume while it is paused or stopped part-way; neither once it has finished. */
export function runAction(state: RunState): "stop" | "resume" | null {
  if (state === "running") return "stop"
  if (state === "finished") return null
  return "resume"
}

/** `hogwarts#512`: the child issue as the card names it (kun's repo comes as `databayt/hogwarts`). */
export function runRef(r: Pick<LongRun, "repo" | "n">): string {
  return `${r.repo.replace(/^databayt\//, "")}#${r.n}`
}

/** The state word for the muted line. */
export function stateText(state: RunState, isAr: boolean): string {
  return pick(copy[state], isAr)
}

/** The numbers, in a form that reads the same both ways: "2/5". Put it in a ltr span. */
export function progressText(r: Pick<LongRun, "done" | "total">): string {
  return `${r.done}/${r.total}`
}

export type Phase = "idle" | "confirm" | "starting" | "failed"
export type PhaseEvent = "tap" | "cancel" | "start" | "ok" | "fail"

/**
 * The button's two taps. A first tap only asks; only "start" from the question begins; "ok" and "fail" only mean
 * something while starting. Anything else leaves the phase as it is.
 */
export function nextPhase(phase: Phase, event: PhaseEvent): Phase {
  if (event === "tap") return phase === "idle" || phase === "failed" ? "confirm" : phase
  if (event === "cancel") return phase === "confirm" || phase === "failed" ? "idle" : phase
  if (event === "start") return phase === "confirm" ? "starting" : phase
  if (event === "ok") return phase === "starting" ? "idle" : phase
  return phase === "starting" ? "failed" : phase
}

/** One readable line for a failure: the message without an "Error:" prefix, cut to 200 characters. */
export function errorLine(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === "string" ? e : ""
  const line = raw
    .replace(/^Error:\s*/, "")
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean)
  return (line ?? "").slice(0, 200)
}
