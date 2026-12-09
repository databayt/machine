// readiness — which step statuses count as done or as needing work, and the stage list a view shows.
// Pure, so node can test it; use-readiness.ts re-exports every name.
import type { ReadinessView, Stage, StepStatus, StepView } from "./types"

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
