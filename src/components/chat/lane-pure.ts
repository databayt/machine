// chat — the intent lane of this chat (ask, fix, write, ...): what a later run takes from it. Rust reads the lane
// (gate/lanes.rs); this only carries the person's choice to the next send. Not the agent lane of `laneOf`.
import type { IntentLane, LaneChoice } from "../gate/types.ts"
import { shortModel } from "./trace-copy.ts"
import type { RunTrace } from "./trace-fold.ts"

export const choiceOf = (lane: IntentLane | null): LaneChoice | null => lane?.choices.find((c) => c.id === lane.id) ?? null

/**
 * A run's model and effort. What is already named stays. `open` is false for a run a lane does not arrange (a formula, a
 * task, a stage chat, a tool). The person's pick, the Settings pin and another agent win later, in `ask`.
 */
export function laneRun(lane: IntentLane | null, model: string | null, effort: string | null, open: boolean): { model: string | null; effort: string | null } {
  const choice = open ? choiceOf(lane) : null
  return { model: model ?? choice?.model ?? null, effort: effort ?? choice?.effort ?? null }
}

/**
 * The route a newly chosen lane moves the chat to, or null to leave it. Never from plan mode into one that changes things;
 * a mode nobody knows counts as plan.
 */
export function laneRoute(choice: LaneChoice | null, current: string | null | undefined): string | null {
  if (!choice?.route) return null
  return choice.mode === "plan" || current === "auto" ? choice.route : null
}

const named = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * Who took the last send: the model (the one that answered, once it says), the program when it is not Claude, and the agent.
 * `plans` is true for a turn that could only plan, whatever mode the chat is in. Nothing before a run started.
 */
export function chosenParts(t: RunTrace | undefined): { who: string[]; plans: boolean } {
  const r = t?.route
  if (!t || !r) return { who: [], plans: false }
  const model = shortModel(t.init?.model ?? r.model)
  const last = t.fallbacks.at(-1)?.to ?? r.driver
  const program = last && last !== "claude" ? named(last) : null
  return { who: [...new Set([program, model && named(model), r.agent].filter((x): x is string => !!x))], plans: r.permission === "plan" }
}

/** The formula Kun matched, in words: `marketing.post.publish` reads "Post publish". Null when none matched. */
export function formulaWords(id: string | null | undefined): string | null {
  const words = (id ?? "").split(".").slice(1).join(" ").replace(/[-_]/g, " ").trim()
  return words ? named(words) : null
}

/** kun's kinds with the model and effort the person chose for each in Settings standing over kun's own. */
export const withOwn = (all: LaneChoice[], own: Partial<Record<string, { model?: string | null; effort?: string | null }>> | null | undefined): LaneChoice[] =>
  all.map((c) => ({ ...c, model: own?.[c.id]?.model ?? c.model, effort: own?.[c.id]?.effort ?? c.effort }))
