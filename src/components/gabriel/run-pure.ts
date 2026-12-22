// gabriel — what an accepted plan's run may do in the chat's mode, and its state in words.
// Pure: no React, no IPC (node --test src/components/gabriel/run.test.ts).
import type { Mode } from "../chat/permission-pure.ts"
import { runCopy } from "./run-config.ts"
import type { PlanRun, RunState } from "./types.ts"

/** The chat's mode is the limit: `open` opens the issues and runs nothing, `step` waits for a press before each step, `all` runs through. */
export type RunLimit = "open" | "step" | "all"
export const limitOf = (mode: Mode): RunLimit => (mode === "plan" ? "open" : mode === "manual" || mode === "acceptedits" ? "step" : "all")

/** The states a press starts again from. */
const AGAIN: readonly RunState[] = ["waiting", "failed", "held", "needs-owner", "busy", "blocked", "stopped"]
/** Plan mode runs nothing, before the issues are open and after. */
export const canRun = (run: PlanRun | null, limit: RunLimit): boolean => limit !== "open" && (!run || AGAIN.includes(run.state))

/** The button's words: the next step after one that finished, the same step again after one that did not. */
export function runLabel(run: PlanRun | null): { en: string; ar: string } {
  if (!run) return runCopy.run
  return run.state === "waiting" ? runCopy.next : runCopy.again
}

/** One line on where the run stands, and what it lacks. */
export function runLine(run: PlanRun, isAr: boolean): { text: string; detail: string | null } {
  const t = (c: { en: string; ar: string }) => (isAr ? c.ar : c.en)
  const detail = run.state === "held" ? run.missing.join(" · ") : run.state === "failed" ? run.reason : run.state === "needs-owner" ? run.refs.join(isAr ? "، " : ", ") : null
  return { text: t(runCopy.state[run.state]), detail: detail || null }
}

/** A step's state while the plan runs: what GitHub last said, with the run's own steps ahead of it (GitHub is read less often). */
export function stepState(ref: string, child: string | null, run: PlanRun | null): string | null {
  if (child === "closed") return child
  if (run?.state === "running" && run.steps.some((s) => s.ref === ref)) return "running"
  if (run?.step?.ref !== ref) return child
  if (run.state === "failed" || run.state === "stopped") return run.state
  return child
}
