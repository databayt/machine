// gate — the one silent pipeline of a send. Rust's `prepare` (gate/prepare.rs) does the work; this is the page's side of it: it asks
// what Rust cannot, the front layer's reader and the refine (both models, on the page), and calls again with the same input and the
// answers, until Rust is done. A send is one call when nobody has to be asked.
// node --test src/components/gate/actions.test.ts
import { askFront, type FrontAskSpec, type FrontReplies } from "../front/ask.ts"
import type { RequestSignals } from "../chat/request-pure.ts"
import type { FrontOutcome, FrontSource } from "../front/types.ts"
import type { IntentPick } from "../intent/types.ts"
import type { Gate, GatePack, GateSource, IntentLane, LedgerLine, Stages, TaskSpec } from "./types.ts"

export interface PrepareInput {
  raw: string
  source: GateSource
  selectedDept: string
  repo: string | null
  /** Autocorrects the person undid this session ("from→to", lower or as typed): the gate must not redo them at send. */
  rejected?: ReadonlySet<string>
  lang: "ar" | "en"
  hidden?: readonly string[]
  /** What the person picked from the home box's options: they count while their words are still in the text. */
  picks?: readonly IntentPick[]
  /**
   * `full`: a new chat's first message: score, route, refine when loose, enhance.
   * `record`: a reply, a filled formula or anything already shaped: corrected and recorded, nothing else changes.
   */
  mode: "full" | "record"
  /** In `record` mode: the route the send already runs on (kept in the ledger). */
  route?: string | null
  /** Runs the existing refine once: the refined text and the route ids it may name. Rejects on a refusal or a failure. */
  refine?: (text: string, dept: string) => Promise<string>
  /**
   * `full` only: who reads the first message when the gate left something open. Null or absent: nobody does, and the
   * send is exactly what it was before the front layer.
   */
  front?: FrontSource | null
  /** A private chat is never offered the split card. */
  private?: boolean
  /** The person, or an option they tapped, chose the route: an intent lane leaves it. */
  routePicked?: boolean
  /** One request (settings `oneRequest`): what the controls add to the words. Given, the prompt is always the standard form. */
  signals?: RequestSignals | null
  /** Show what the gate makes of the words and nothing else: nothing is written, asked or refined (the docs' preview). */
  preview?: boolean
}

export interface Prepared {
  gate: Gate
  /** What the agent is asked. The person's bubble keeps `gate.raw`. */
  prompt: string
  /** The department to run in when the gate picked one other than the selected one, else null. */
  department: string | null
  /** The route id to run on (full mode), else null: the caller's route stands. */
  route: string | null
  plan: boolean
  pack: GatePack | null
  /** The ledger id, or empty when the ledger could not be written. */
  id: string
  line: LedgerLine | null
  refined: boolean
  /** The structured task of this send (recorded, never shown). */
  task: TaskSpec
  /** What the front layer did: run on as today (with whatever it filled in), show an answer, or open the split card. Local only. */
  front: FrontOutcome
  /** Whole milliseconds per step; `refine` only when it ran; `record` is the ledger write (it is not on the ledger line itself). */
  stages: Stages & { record: number }
  /** The intent lane of a first message; null when unsure or there is no table. */
  intentLane: IntentLane | null
  /** What the person's words gave each lane (gate/lanes.rs `scores`); empty when they were not scored. Never uploaded. */
  laneScores: { id: string; score: number }[]
  /** The details the first reading found filled; null when nothing could be read. */
  filled: string[] | null
}

/** One answer of Rust's `prepare`: done, or what to ask before calling again. */
export type PrepareStep =
  | { kind: "done"; prepared: Prepared }
  | { kind: "front"; ask: FrontAskSpec }
  | { kind: "refine"; text: string; dept: string }

/** What Rust is handed: the input as data (the sources become their names, the refine a flag), the send's id, and the answers so far. */
export interface PrepareWire {
  raw: string
  source: GateSource
  selectedDept: string
  repo: string | null
  rejected: string[]
  lang: "ar" | "en"
  hidden: string[]
  picks: IntentPick[]
  mode: "full" | "record"
  route: string | null
  id: string
  front: { name: string; serial: boolean; noBrief: boolean; noIntent: boolean } | null
  private: boolean
  routePicked?: boolean
  refine: boolean
  preview: boolean
  signals?: RequestSignals
  standard?: boolean
  replies: { front?: FrontReplies; refine?: { text: string | null; ms: number } }
}

/** Asks and calls again at most this many times (a front layer, then a refine, then done). */
const STEPS = 4

/**
 * The silent pipeline for one send. `call` is Rust's `prepare` (`plugin:gate|prepare`). Rejects only when the app cannot answer at
 * all; the caller sends the person's words as typed then.
 */
export async function runPrepare(i: PrepareInput, call: (wire: PrepareWire) => Promise<PrepareStep>, id: string = crypto.randomUUID()): Promise<Prepared> {
  const front = i.mode === "full" && !i.preview ? (i.front ?? null) : null
  const wire: PrepareWire = {
    raw: i.raw,
    source: i.source,
    selectedDept: i.selectedDept,
    repo: i.repo,
    rejected: [...(i.rejected ?? [])],
    lang: i.lang,
    hidden: [...(i.hidden ?? [])],
    picks: [...(i.picks ?? [])],
    mode: i.mode,
    route: i.route ?? null,
    id,
    front: front ? { name: front.name, serial: !!front.serial, noBrief: !!front.noBrief, noIntent: !!front.noIntent } : null,
    private: !!i.private,
    refine: !i.preview && !!i.refine,
    preview: !!i.preview,
    replies: {},
    ...(i.routePicked ? { routePicked: true } : {}),
    ...(i.signals ? { signals: i.signals, standard: true } : {}),
  }
  for (let n = 0; n < STEPS; n++) {
    const step = await call(wire)
    if (step.kind === "done") return step.prepared
    if (step.kind === "front") {
      if (!front) throw new Error("asked for a reader the page did not name")
      wire.replies.front = await askFront(front, step.ask)
    } else {
      const t0 = performance.now()
      let text: string | null = null
      try {
        text = i.refine ? await i.refine(step.text, step.dept) : null
      } catch {
        // a refusal or a failure: the unrefined text goes on
      }
      wire.replies.refine = { text, ms: Math.round(performance.now() - t0) }
    }
  }
  throw new Error("prepare did not finish")
}
