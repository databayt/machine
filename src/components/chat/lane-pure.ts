// chat — the intent lane of this chat (ask, fix, write, ...): what a later run takes from it. Rust reads the lane
// (gate/lanes.rs); this only carries the person's choice to the next send. Not the agent lane of `laneOf`.
import type { IntentLane, LaneChoice } from "../gate/types.ts"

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
