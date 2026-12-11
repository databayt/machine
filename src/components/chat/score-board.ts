// chat — the shapes of the home options' scoring: the wire types of `station.mjs board --all --json`, the weights and caps,
// and what a scored row is. Pure: no React, no IPC (node --test src/components/chat/score.test.ts).
import type { Board } from "../pack/types.ts"
import type { HomeOption } from "./options.ts"
import type { SprintUrgency } from "./score-signals.ts"

// ---- the wire types of `station.mjs board --all --json` ----------------------------------------------
// Hand-written and kept here (not in pack/types.ts, which ts-rs regenerates and would drop them).

/** What tapping a candidate does: fill a formula, write a prompt, open an app page, run a tool. */
export type CandidateAction = "fill" | "prompt" | "open" | "run"

/** The server-side signals of one candidate (0..1 each); the client computes the rest. */
export interface CandidateBase { waiting: number; continue: number; sprint: number; drive: number; due: number; habit: number; repo: number }

/** One scorable action of the board: a formula or a quick action. */
export interface BoardCandidate {
  /** The formula id or the quick action's id. */
  id: string
  kind: "formula" | "quick"
  action: CandidateAction
  /** `waiting`, `next` or `start`. */
  role: string
  label: { en: string; ar: string }
  icon: string | null
  route: string | null
  /** `build`, `research`, ... or null when unknown. */
  lane: string | null
  /** The slot values handed to `fill`. */
  set: Record<string, string>
  /** A quick action's prompt with `{repo}`, `{block}`, `{sub}`, `{issue}` not substituted. */
  prompt: string | null
  /** The app route an `open` action navigates to. */
  open: string | null
  /** The tool a `run` action executes. */
  exec: { argv: string[] } | null
  repos: string[]
  subs: string[]
  blocks: string[]
  /** Trigger phrases and labels (en + ar), lowercased: for text, sub and block matching. */
  terms: string[]
  base: CandidateBase
  why: string[]
  health_only: boolean
  /** A quick action's named formula, or a formula candidate's own id. Absent on an older kun. */
  formula?: string | null
  /** Tags, already folded into `terms` server-side. */
  tags?: string[]
  /** Old ids of a renamed quick action (e.g. `quick.tech.0`): the log migrates them. */
  was?: string[]
}

/** `board --all`: today's board plus the weights and every candidate. */
export type BoardAll = Board & { weights: Record<string, number>; candidates: BoardCandidate[] }

/** The station's weights (`engine.json board.weights`); used when the board sent none. */
export const DEFAULT_WEIGHTS: Record<string, number> = {
  waiting: 5, continue: 3, sprint: 3, drive: 2, due: 2, habit: 1,
  repo: 2, sub: 2, block: 3, issue: 3, target: 2, pool: 1, picked: 2, typed: 2, dismiss: -2, stale: -1, urgent: 1, sentence: 6,
}
export const DAY_MS = 86_400_000
/** A dismissal counts for this long. */
export const DISMISS_DAYS = 7
/** Shown this often and never picked makes an option stale. */
export const STALE_SHOWN = 3
/** The most options of one id family on the home. */
export const FAMILY_MAX = 2
/** The pool prompts that join as candidates. */
export const POOL_CANDIDATES = 5
export const HALF_LIFE_DAYS = 30
/** A read score at or under this adds nothing. Weight 6 and floor 0 won on the exam's train questions (weights 1-6 x floors 0-0.25). */
export const SENTENCE_FLOOR = 0

export interface PoolItem { text: string; count: number; lastMs: number }
export interface ReadItem { id: string; score: number }
export interface LogItem {
  id: string; picks: number; dismissals: number; shown: number; lastDismissMs: number
  /** Picks of this id in the repo and sub being ranked. */
  picksHere: number
  /** When it was last picked (any context), 0 when never. */
  lastPickMs: number
}

export interface RankExtras {
  /** The person's own sprint: their open tasks rank a little higher as the end or a due date nears. */
  sprint?: SprintUrgency | null
  /** The gate's pool prompts (frequency, recency). */
  pool?: PoolItem[]
  /** "For you": the turn's items. They are scored (waiting), not pinned. */
  turn?: HomeOption[]
  /** The station log per option id. */
  log?: LogItem[]
  /** The sentence reader's list for the typed draft (`station match` → `read`): formula id and score 0..1, best first. */
  read?: ReadItem[]
  nowMs: number
}

export type OptionKind = "fill" | "prompt" | "open" | "run"

/** A home row plus what scoring knows about it. */
export interface ScoredOption extends HomeOption {
  id: string
  kind: OptionKind
  role: string
  score: number
  /** Why it is here: the station's lines, then the client's signals that contributed. */
  why: string[]
  /** Every signal's raw value, 0..1. */
  sig: Record<string, number>
  open: string | null
  exec: { argv: string[] } | null
  /** The formula the row names or runs (a quick action's formula, a formula row's own id); null when none. Not "fill this formula": that is `formula`. */
  runs?: string | null
}
