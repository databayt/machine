// gabriel — the pure part: when a chat is worth splitting into steps, and how a child's state reads.
// No React, no IPC (node --test src/components/gabriel/pure.test.ts).
import { copy, type ChildState } from "./config.ts"

/** The departments that must each score at least this much to count as "addressed". */
const DEPT_SCORE = 2

// Words that hand parts of one job to several people. Conservative: a plain "and" never counts.
const MANY_EN = [
  /\bone (?:agent|worker|person|team|department)\b[^.\n]{0,200}\b(?:another|the other|a second)\b/i,
  /\bhave (?:the )?(?:marketing|sales|tech|technology|support|video|image|rnd|business)\b[^.\n]{0,160}\band (?:the )?(?:marketing|sales|tech|technology|support|video|image|rnd|business)\b/i,
  /\bcoordinate\b/i,
  /\bbring me (?:one|a|an) (?:consolidated|combined|single|unified)\b/i,
]
const MANY_AR = [/نسّق|نسق(?!ا)/, /خطة موحدة|خطة موحّدة/, /قسم\s+\S+[^.\n]{0,100}\sو\s*قسم\s+\S+/, /قسم\s+\S+[^.\n]{0,100}\sوقسم\s+\S+/]

/**
 * True when the chat's first message asks for work across more than one worker or department: at least two
 * departments scoring ≥ 2 in the gate, or wording that hands parts to several people or asks for one combined result.
 */
export function planWorthy(text: string, scores: Record<string, number> | null): boolean {
  if (scores && Object.values(scores).filter((n) => n >= DEPT_SCORE).length >= 2) return true
  const s = text.trim()
  if (!s) return false
  return MANY_EN.some((r) => r.test(s)) || MANY_AR.some((r) => r.test(s))
}

/** A child issue's state as words; an unknown state shows as it is. */
export function stateLabel(state: string, isAr: boolean): string {
  const c = (copy.state as Record<string, { en: string; ar: string }>)[state as ChildState]
  return c ? (isAr ? c.ar : c.en) : state
}

/** The ways a step may be done, as kun's planner names them. */
export const LANES = ["lookup", "research", "build", "mechanical", "free"] as const
/** Who may do a step that only reads (kun's lib/step-agent.mjs); every other step is Claude's. */
export const STEP_AGENTS = [{ id: "claude", name: "Claude" }, { id: "codex", name: "Codex" }, { id: "opencode", name: "opencode" }] as const
export const readsOnly = (lane: string): boolean => lane === "lookup" || lane === "research"
export const agentName = (id: string): string => STEP_AGENTS.find((a) => a.id === id)?.name ?? id

/** A lane in words; one this app does not know is shown as kun wrote it. */
export function laneLabel(lane: string, isAr: boolean): string {
  const c = (copy.lane as Record<string, { en: string; ar: string } | undefined>)[lane]
  return c ? (isAr ? c.ar : c.en) : lane
}
