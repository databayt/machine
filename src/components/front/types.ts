// front — shapes shared by the pure flow, the IPC wrapper and the chat. Hand-written (not ts-rs): the Rust side is
// front/mod.rs, which answers in the shapes of kun's `FrontResponse` (src/lib/contract.ts) plus the wait in `ms`, and a
// local reason on failure.
import type { FrontBrief, FrontDecision, FrontOp, FrontStep } from "../../lib/contract.ts"

export type { FrontBrief, FrontDecision, FrontOp, FrontStep }

/** What the flow asks a source for. */
export interface FrontAsk {
  op: FrontOp
  text: string
  /** The department the gate already picked: the model is told, never asked to change it. */
  dept?: string | null
  /** `split` only: the repo the steps are for. */
  repo?: string | null
  /** The message looks like several jobs (`severalJobs`): a source may refuse to read it, or hand it to a bigger reader. */
  several?: boolean
}

/**
 * One answer. `reason` is the server's (`capped`, `daily`, `timeout`, ...) or the app's (`setting`, `no_token`, `offline`,
 * `status`, `bad_json`, `bad_reply`, `too_long`, and for this computer's model `not_installed`, `too_slow`, `port_busy`,
 * `start_failed`, `cut_off`, `several`). `source` is who answered, when a source that combines others sets it.
 */
export type FrontReply =
  | { ok: false; reason: string; ms: number; source?: string }
  | { ok: true; op: "decide"; decision: FrontDecision; ms: number; source?: string }
  | { ok: true; op: "split"; steps: FrontStep[]; ms: number; source?: string }
  | { ok: true; op: "brief"; brief: FrontBrief; ms: number; source?: string }
  | { ok: true; op: "intent"; intent: string; ms: number; source?: string }

/**
 * Who reads a first message. The one seam of the front layer: `haiku` (the Rust command, which posts to kun) and `local`
 * (the 2B on this computer) are two sources, chosen or combined by `choice.ts` from the person's setting; nothing else
 * changes. `call` must not reject; a source that cannot answer returns `{ ok: false, reason }`.
 */
export interface FrontSource {
  /** Shown in the trace: `haiku`, `local`. A reply's own `source` wins (a source that combines others names the one that answered). */
  name: string
  /**
   * True when the reader is slow and has one slot (the 2B): the brief is asked for after the decision, never beside it, and
   * only when the decision is "run on" (a message that is answered or split needs no brief).
   */
  serial?: boolean
  /** True when this reader writes no brief: a loose text keeps today's refine and no brief is asked for (not a failure). */
  noBrief?: boolean
  /** True when this reader may not ask Haiku for the intent lane: the lane then comes from the words alone (not a failure). */
  noIntent?: boolean
  call(ask: FrontAsk): Promise<FrontReply>
}

/** What the front layer did for one send, kept on the run's trace (this computer only, never uploaded). */
export interface FrontNote {
  /** The source that was asked (null when none was). */
  source: string | null
  /** What it decided. Null when it was not asked or did not answer. */
  kind: "answer" | "delegate" | "split" | "unsure" | null
  /** What of it was used: `answer`, `split`, `brief`, `dept tech`, `route plan`, joined by " · ". Null when nothing was. */
  applied: string | null
  /** Why it was not used, or not all of it: `placed`, `timeout`, `unauthorised`, `private`, ... */
  reason: string | null
  /** The wait for the decision, in ms. */
  ms: number | null
  /** The wait for the brief, in ms, when one was asked. */
  briefMs: number | null
}

/** What `prepare` hands the chat about the front layer: run on as today (with whatever it changed), show an answer, or open the split card. */
export type FrontOutcome =
  | { kind: "run"; note: FrontNote | null }
  | { kind: "answer"; reply: string; note: FrontNote }
  | { kind: "split"; note: FrontNote }
