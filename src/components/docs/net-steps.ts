// docs/net-steps — which choices each layer of the chat network holds in its dialog, and when a choice has no say. No React.
// (node --test src/components/docs/net-pure.test.ts)
import type { Case } from "./net-pure.ts"

export type PickId = "words" | "lane" | "route" | "agent" | "model" | "effort" | "pay" | "long" | "claude" | "at" | "refine"

/** A choice sits in the step it decides, and in the steps that stay on the road when its own does not. */
const STEP_PICKS: Record<string, PickId[]> = {
  door: ["words"],
  write: ["at", "refine"],
  check: ["words", "agent", "lane", "long"],
  gate: ["words", "lane"],
  reader: ["words", "lane", "claude"],
  lane: ["lane", "route", "words"],
  pay: ["pay", "long", "claude"],
  route: ["route", "lane"],
  model: ["model", "effort", "pay", "claude"],
  who: ["agent", "pay", "claude"],
  tool: ["lane", "agent"],
  end: ["route", "agent", "pay", "long", "claude"],
}
export const picksAt = (layer: string): PickId[] => STEP_PICKS[layer] ?? []

/** A choice the message's road never asks for, so its select is off. `reading`: the gate reads a typed sentence itself. */
export function isOff(id: PickId, c: Case, reading: boolean): boolean {
  // A command and live talk end before the lane; a ready request and a /skill take none.
  const short = c.door === "command" || c.door === "live"
  const noWords = short || c.door === "stage" || c.door === "option" || c.door === "newtab"
  const claude = c.agent === "kun"
  if (id === "words") return noWords || reading
  if (id === "lane") return short || c.door === "stage" || c.long || reading || ["formula", "skill", "talk"].includes(c.words)
  if (id === "at" || id === "refine") return noWords
  if (id === "long") return noWords || !claude
  if (id === "model" || id === "effort") return short || !claude || c.free || c.long
  if (id === "pay") return short || !claude
  if (id === "route") return short || c.long
  if (id === "agent") return short
  return false
}
