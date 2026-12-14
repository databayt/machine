// front — asking the reader (the part of the front layer that cannot be Rust's: the 2B and the timers live on the page).
// Rust's `prepare` says what to ask (`front/stage.rs`: the text, the department, the scores, whether a brief is wanted); this
// asks the chosen source and hands the answers back. It never throws: a source that fails answers `{ ok: false }`.
import { severalJobs } from "./several.ts"
import type { FrontAsk, FrontReply, FrontSource } from "./types.ts"

/** What Rust's `prepare` wants asked (`AskSpec`). */
export interface FrontAskSpec {
  text: string
  dept: string | null
  /** The gate's per-department scores, for the several-jobs test. */
  scores: Record<string, number>
  wantBrief: boolean
  /** The words did not settle the intent lane: ask for it beside the decision. */
  wantIntent?: boolean
}

/** The answers: the decision, and the brief and the intent lane when they were asked for. */
export interface FrontReplies {
  decide: FrontReply
  brief: FrontReply | null
  intent?: FrontReply
}

/** Whole, non-negative milliseconds: Rust reads the wait as an integer, and a fractional one would refuse the whole send. */
const whole = (r: FrontReply): FrontReply => ({ ...r, ms: Number.isFinite(r.ms) ? Math.max(0, Math.round(r.ms)) : 0 })

const FAILED: FrontReply = { ok: false, reason: "error", ms: 0 }
const safely = (source: FrontSource, ask: FrontAsk): Promise<FrontReply> => Promise.resolve().then(() => source.call(ask)).then(whole).catch(() => FAILED)

/**
 * Decide, and brief in the same wait when the text is loose and the source writes briefs. A serial source (the 2B: slow, one slot)
 * decides first and writes the brief only when the message runs on; a message that is answered or split needs none. Never two calls
 * at once on a serial source. The intent lane is not that source's slot (it is Haiku's alone): it starts first, beside the rest.
 */
export async function askFront(source: FrontSource, spec: FrontAskSpec): Promise<FrontReplies> {
  const several = severalJobs(spec.text, spec.scores)
  const ask = (op: "decide" | "brief" | "intent"): FrontAsk => ({ op, text: spec.text, dept: spec.dept, several })
  const wantBrief = spec.wantBrief && !source.noBrief
  const intent = spec.wantIntent && !source.noIntent ? safely(source, ask("intent")) : null
  const withLane = async (r: FrontReplies): Promise<FrontReplies> => (intent ? { ...r, intent: await intent } : r)
  if (source.serial) {
    const decide = await safely(source, ask("decide"))
    const runsOn = decide.ok && decide.op === "decide" && (decide.decision.kind === "delegate" || decide.decision.kind === "unsure")
    return withLane({ decide, brief: wantBrief && runsOn ? await safely(source, ask("brief")) : null })
  }
  const [decide, brief] = await Promise.all([safely(source, ask("decide")), wantBrief ? safely(source, ask("brief")) : Promise.resolve(null)])
  return withLane({ decide, brief })
}
