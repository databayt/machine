// gate — shapes shared by the pure pipeline, the IPC wrappers and the page.
// Hand-written (not ts-rs): the Rust side is gate/mod.rs, gate/ledger.rs and gate/vocab.rs.
import type { Keywords, Formula, Route } from "../pack/types.ts"

/** Where the words came from: the keyboard, or the microphone. */
export type GateSource = "typed" | "voice"

/** `~/.kun/gate-vocab.json`, written by the learner. Every part may be empty; the file may be missing. */
export interface Vocab {
  version: number
  /** A typo (whole word) and what it should have been. */
  dictionary: Record<string, string>
  /** Words and phrases that mean a department; the weight is added to that department's score. */
  phrases: { phrase: string; dept: string; weight: number; count: number }[]
  /** A phrase that was sent to `from` and belonged to `to`: it subtracts from `from`. */
  misroutes: { phrase: string; from: string; to: string }[]
  /** Whole sentences people send often, with their department. Feeds the autocomplete pool. */
  intents: { text: string; dept: string; count: number }[]
  /** Words the speech recogniser should favour. */
  hotwords: string[]
}

/** One formula of a department as the gate reads it (`departments/<dept>/formulas/<id>.md`). */
export interface GateFormula {
  id: string
  /** The route id the formula runs in, when the header names one. */
  route: string | null
  triggers: { en: string[]; ar: string[] }
  /** The text after the header: `## Task` ... with `{{slot}}` placeholders. */
  body: string
}

/** One sub-department as the gate reads it (`subs` in the department's pack.json). Every field but the name may be empty. */
export interface GateSub {
  name: string
  keywords: { en: string[]; ar: string[] }
  /** Formula ids of the department that belong to this sub. */
  formulas: string[]
  /** `door`: the name is an ordinary word, so the sub is reached by address only (`script: ...`). */
  word?: "door"
  /** The Arabic title of a door sub: its second address. */
  title_ar?: string
}

/** A department's pack as the gate scores it (`plugin:gate|packs`): the pack loader's data plus `items` and `repos`. */
export interface GatePack {
  department: string
  keywords: Keywords
  /** `skill:build`, `agent:tech`, ... */
  items: string[]
  repos: string[]
  routes: Route[]
  default_route: string | null
  constraints: string[]
  formula: Formula | null
  lead: string | null
  /** The department's formulas: their trigger phrases score, the best match is carried through. */
  formulas?: GateFormula[]
  /** The sub-departments: their words count toward this department, and the best one is reported (`Gate.sub`). */
  sub_rules?: GateSub[]
}

/** `pending` until the run ends. */
export type Outcome = "pending" | "ok" | "fail" | "fallback"

/** One prompt in `~/.kun/machine/prompts.jsonl` (see gate/ledger.rs). `ts` and `hash` are stamped by Rust. */
export interface LedgerLine {
  id: string
  ts: string
  source: GateSource
  raw: string
  corrected: string
  enhanced: string
  dept: string | null
  score: number
  margin: number
  route: string | null
  agent: string | null
  lane: string | null
  skills: string[]
  repo: string | null
  sessionId: string | null
  outcome: Outcome
  ms: number
  synced: boolean
  /** sha256 hex of author + "\n" + ts + "\n" + raw. */
  hash: string
  /** The formula id the gate matched, when one did. Older lines have none. */
  formula?: string | null
  /** The sub-department of `dept` the gate picked. Older lines have none. */
  sub?: string | null
  /** The task category id (`categories.json`). Older lines have none. */
  category?: string | null
  /** What the gate assumed instead of asking. */
  assumptions?: string[]
  /** A repo the text named that is not the working repo. */
  repoNamed?: string | null
  /** The request was rewritten by refine before it reached the agent. */
  refined?: boolean
  /** The intent lane of a first message (`ask`, `fix`, ...; not `lane`, the engine's). Local only, never uploaded. */
  intent?: string | null
  /** Whole milliseconds per step of `prepare()`; absent on older lines. Not `ms`, which is the run's duration. */
  stages?: Stages
}

/** One intent lane as a department would run it (gate/lanes.rs): its names and what it fills in. */
export interface LaneChoice {
  id: string
  en: string
  ar: string
  /** The lane's route when the department's pack has it, and that route's permission mode. */
  route: string | null
  mode: string | null
  model: string | null
  effort: string | null
}

/** The lane of a first message, and every lane the person may change it to. */
export interface IntentLane {
  id: string
  choices: LaneChoice[]
}

/** How long each step of one send took, in whole milliseconds (`refine` only when it ran). */
export interface Stages {
  load: number
  gate: number
  refine?: number
  enhance: number
}

/** An entry of the pool index (`plugin:gate|pool`). */
export interface PoolEntry {
  text: string
  /** `prompt`: a whole sentence. `gram`: one to three words. */
  kind: "prompt" | "gram"
  dept: string
  count: number
  /** ISO time of the latest use; empty for an intent. */
  last: string
}

/** The department the words point at, and why. */
export interface DeptScore {
  /** The pick: top score at least 2 and ahead of the next by at least 1. Null: the person's own choice stands. */
  dept: string | null
  score: number
  margin: number
  /** The hits behind the leading department, e.g. `kw:tech`, `skill:fix`, `repo:hogwarts`, `phrase:reel`. */
  why: string[]
  /** Every department's score, for tests and the ledger. */
  scores: Record<string, number>
}

/** What the pure pipeline knows about one message. */
export interface Gate {
  source: GateSource
  raw: string
  /** The raw text with the dictionary's whole-word fixes. */
  corrected: string
  fixes: { from: string; to: string }[]
  /** The gate's pick, or null when the selected department stands. */
  dept: string | null
  /** The department the message runs in: the pick, else the selected one. */
  usedDept: string
  score: number
  margin: number
  why: string[]
  /** The route id inside `usedDept`'s pack, or null when it has none. */
  route: string | null
  /** The route's mode: `plan` runs read-only. */
  mode: string | null
  agent: string | null
  lane: string | null
  skills: string[]
  repo: string | null
  /** The repo selected in the chat (where the run executes), or null. */
  workRepo: string | null
  /** A repo of the pack named in the text, whatever is selected. */
  repoNamed: string | null
  /** The best-matching formula of `usedDept`, or null. Its route wins over the pack's default. */
  formula: string | null
  /** The sub-department of `usedDept` the words or the matched formula point at, or null. */
  sub: string | null
  /** Fewer than PROBE_MIN_WORDS words, or no department: refine first. */
  loose: boolean
  /** The text asked to act now. */
  act: boolean
  /** Every department's score for the text (what `dept` was picked from). */
  scores?: Record<string, number>
}

// ---- prompt intelligence: the structured task -------------------------------------------------------

/** One task category (`kun/departments/_shared/categories.json`). */
export interface GateCategory {
  id: string
  version: number
  name?: { en?: string; ar?: string }
  triggers: { en: string[]; ar: string[] }
  requires: GateRequire[]
  deliverable: string[]
  acceptance: string[]
}

/** A piece of information a category needs. Satisfied by any of `any` in the text, or (`context: "repo"`) by a repo. */
export interface GateRequire {
  id: string
  label: { en: string; ar?: string }
  any?: { en: string[]; ar: string[] }
  context?: "repo"
}

export interface CategoryFile {
  version: number
  /** The category used when no trigger hits (general), or null. */
  fallback: string | null
  categories: GateCategory[]
}

/** Where one fact of the task came from, and how sure it is. */
export interface TaskSource {
  kind: "typed" | "voice" | "department" | "repo" | "repo-mention" | "formula" | "refine" | "brief" | "attachment"
  value?: string
  authority: "explicit" | "selected" | "inferred" | "provided"
}

/** The versioned structured task behind one send. Recorded, never shown. */
export interface TaskSpec {
  version: 1
  id: string
  /** The raw text as typed or spoken. */
  original: string
  corrected: string
  refined: string | null
  sources: TaskSource[]
  department: { id: string; sub: string | null; by: "words" | "selected" }
  repo: { working: string | null; named: string | null; mismatch: boolean }
  category: { id: string; version: number } | null
  /** `department`: a department formula matched; `pack`: the pack's generic formula. */
  formula: { id: string | null; by: "department" | "pack" }
  assumptions: string[]
  missing: { id: string; label: string }[]
  act: boolean
}

/** A finished run the ledger kept a trace of (gate/recent.rs): its words, and the trace with its tools by name only. */
export interface RecentRun {
  id: string
  ts: string
  source: string
  raw: string
  /** The intent lane; null when unsure, and on lines older than lanes. */
  intent: string | null
  refined: boolean
  outcome: string
  /** A `RunTrace` (chat/trace-fold.ts) as it was stored: read it field by field. */
  trace: unknown
}
