// setup — what "Fix everything" has said so far, as the chat draws it (node --test src/components/setup/fix-pure.test.ts).
// No React, no IPC: run events go in, the phase, the steps worth a line and the agent's words come out.
import { isPassing } from "./stage-status.ts"
import type { StepStatus } from "./types.ts"

export type FixPhase = "idle" | "install" | "doctor" | "agent" | "done" | "stopped" | "failed"

export interface FixState {
  phase: FixPhase
  /** The newest status of every step this run reported. */
  steps: Record<string, { status: StepStatus; detail: string }>
  /** The steps that get a line: the ones that needed work at some point, in the order they first did. */
  listed: string[]
  /** What the runner says it is doing now. */
  progress: string
  /** The repair agent's own words. */
  agent: string
  errors: string[]
  /** Goes up whenever the catalog view is worth reading again. */
  version: number
}

export type FixEvent =
  | { type: "begin" }
  | { type: "phase"; phase: FixPhase }
  | { type: "step"; id: string; status: StepStatus; detail: string }
  | { type: "progress"; label: string }
  | { type: "agent"; text: string }
  | { type: "error"; message: string }

export const idleFix: FixState = { phase: "idle", steps: {}, listed: [], progress: "", agent: "", errors: [], version: 0 }

export const isRunning = (phase: FixPhase): boolean => phase === "install" || phase === "doctor" || phase === "agent"

const AGENT_MAX = 8000

/** A step that was already fine, was not looked at or was skipped never gets a line of its own. */
const worthALine = (status: StepStatus) => status !== "pass" && status !== "pending" && status !== "skip"

export function fixReduce(s: FixState, e: FixEvent): FixState {
  switch (e.type) {
    case "begin":
      return { ...idleFix, phase: "install", version: s.version + 1 }
    case "phase":
      return { ...s, phase: e.phase, progress: "", version: s.version + 1 }
    case "step": {
      const listed = worthALine(e.status) && !s.listed.includes(e.id) ? [...s.listed, e.id] : s.listed
      return { ...s, listed, steps: { ...s.steps, [e.id]: { status: e.status, detail: e.detail } } }
    }
    case "progress":
      return { ...s, progress: e.label }
    case "agent":
      return { ...s, agent: (s.agent + e.text).slice(-AGENT_MAX) }
    case "error":
      return s.errors.includes(e.message) ? s : { ...s, errors: [...s.errors, e.message] }
  }
}

/** The listed steps split into what is now good and what is still open. */
export function tally(s: FixState): { fixed: string[]; open: string[] } {
  const fixed = s.listed.filter((id) => isPassing(s.steps[id]!.status))
  return { fixed, open: s.listed.filter((id) => !fixed.includes(id)) }
}
