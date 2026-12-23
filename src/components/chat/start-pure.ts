// chat — one way to start a request: the decisions of `startRequest` (what a tap does, when to ask, which state follows).
// Pure: no React, no IPC; content.tsx wires the deps (node --test src/components/chat/start.test.ts).
import type { IntentQuestion, IntentQuestions, IntentQuestionsRequest } from "../intent/types.ts"
import { toAsk } from "../intent/pure.ts"
import type { GateSource } from "../gate/types.ts"
import type { IntentPick } from "../intent/types.ts"
import type { AskQuestion } from "./ask-pure.ts"

/** Where a request comes from: it decides which questions are asked and whether "Back to settings" exists. */
export type StartFrom = "gear" | "option" | "chip" | "typed" | "handoff"

/** What `startRequest` takes. A `formula` is filled by the station; a plain `prompt` goes through the gate as a typed message. */
export interface StartReq {
  dept: string
  formula?: string | null
  prompt?: string | null
  set?: Record<string, string>
  /** The one line the card shows (already in the person's language). */
  sentence?: string
  route?: string | null
  /** A discussion (`handoff.ts`): a plan route or nothing, about this repo. */
  plan?: { repo: string }
  from?: StartFrom
  /** The slots the person touched in the gear: never asked again; with `from: "gear"` untouched optional ones are asked too. */
  touched?: string[]
  /** The gear's 5-second ring started it. */
  auto?: boolean
  /** What the panel already asked for this composition: used only when asking again says "cannot say". */
  known?: IntentQuestions | null
  /** What a typed message carried: its References block (files, links, @ tags, a CRM record), its folders and the options picked. */
  refs?: string
  dirs?: string[]
  source?: GateSource
  picks?: IntentPick[]
  /** The door has asked already: the formula asks nothing more. */
  quiet?: boolean
  /** The person's own words (the awareness line reads them; a filled formula is never read for them). */
  words?: string
  /** The fill failed: a typed message sends the person's own words, a tap puts the option's text in the box, the gear does nothing. */
  fallback?: () => void
  /** Another start or run was already going: nothing began, the words go back to the box. */
  refused?: () => void
}

/** What the controller needs from a filled formula. */
export interface FilledLite {
  id: string
  prompt: string
  route: string | null
  record: string
  missing: string[]
  model: string | null
  effort: string | null
}

export interface RunJob {
  req: StartReq
  filled: FilledLite
  slots: Record<string, string>
  sentence: string
}

export interface StartDeps {
  busy: () => boolean
  askFirst: () => Promise<boolean>
  /** One fill through the station with `set` as the slots (it may switch the department silently); `slots` is what was passed. */
  fill: (req: StartReq, set: Record<string, string>) => Promise<{ filled: FilledLite; slots: Record<string, string> }>
  questions: (r: IntentQuestionsRequest) => Promise<IntentQuestions | null>
  repo: () => string | null
  lang: () => "en" | "ar"
  /** The one-line card in the transcript (before the fill), and its removal. */
  showCard: (sentence: string) => void
  dropCard: () => void
  closePanel: () => void
  openPanel: () => void
  /** Starts the run of a filled formula; resolves when the run is over. */
  run: (job: RunJob) => Promise<void> | void
  /** A plain prompt, through the gate (`sendRouted`); resolves when the run is over. */
  sendPlain: (req: StartReq) => Promise<void> | void
}

export interface Pending {
  req: StartReq
  filled: FilledLite
  slots: Record<string, string>
  sentence: string
  /** The questions the person sees, and the same as the wizard reads them (a free-text row has no options). */
  shown: IntentQuestion[]
  asks: AskQuestion[]
  /** The preselected option per question (a default), else null. */
  initial: (number | null)[]
}

export interface StartView {
  /** `asking`: the wizard is open and no agent runs; `paused`: Esc closed it, the card stays with Continue. */
  phase: "idle" | "asking" | "paused"
  pending: Pending | null
}

export const IDLE: StartView = { phase: "idle", pending: null }

/** The most untouched optional choices asked of a request from the gear. */
export const MAX_OPTIONAL = 3

/**
 * Which questions a request is asked. A tap or a typed match: only a REQUIRED detail that is open (`ready` false), nothing else.
 * The gear: the required ones, then up to three untouched optional choices (their defaults are preselected). `null` is "cannot say":
 * nothing is asked and the request runs as it is.
 */
export function pickQuestions(q: IntentQuestions | null, from: StartFrom | undefined): IntentQuestion[] {
  if (!q || !q.questions.length) return []
  const required = q.questions.filter((x) => x.required)
  if (from === "gear") return [...required, ...q.questions.filter((x) => !x.required).slice(0, MAX_OPTIONAL)]
  if (q.ready) return []
  return required.length ? required : q.questions
}

/** The wizard's rows for these questions: the option of each default is preselected. */
export function askOf(shown: readonly IntentQuestion[], lang: "en" | "ar"): { asks: AskQuestion[]; initial: (number | null)[] } {
  const initial = shown.map((q) => {
    const i = q.default === null ? -1 : q.options.findIndex((o) => o.value === q.default)
    return i < 0 ? null : i
  })
  return { asks: toAsk(shown, lang), initial }
}

/**
 * What a handed-over request does. It starts in a quiet, empty chat with an empty box, and in a finished one after a new chat
 * (`reset`: the request stays for the new chat). During a run the box is filled only when it is empty; otherwise neither the run nor
 * the words are lost, and the request is kept out.
 */
export function handoffPlan(s: { busy: boolean; empty: boolean; boxText: string }): "start" | "reset" | "fill" | "drop" {
  const words = s.boxText.trim().length > 0
  if (!s.busy && s.empty && !words) return "start"
  // A finished chat with an empty box gives way to a new one, which takes the request (the old `?prompt=` push opened a fresh chat too).
  if (!s.busy && !words) return "reset"
  return words ? "drop" : "fill"
}

/** A `?prompt=` address is only ever text for the box: nothing here can start a request. */
export function addressAction(prompt: string | null | undefined): { kind: "fill"; text: string } | null {
  const text = (prompt ?? "").trim()
  return text ? { kind: "fill", text } : null
}


/** What a run sends: the filled prompt ends with the same References block the person's message had (a CRM row keeps the run private). */
export const promptWithRefs = (prompt: string, req: Pick<StartReq, "refs">): string => (req.refs ? `${prompt}${req.refs}` : prompt)

/**
 * The gate a formula run passes, as `sendRouted` passes it: `record` mode (the ledger and the pool still learn, a spoken message keeps its
 * `voice` source). None for the gear, a task's run, a stage chat or a work order.
 */
export function gateFor(req: Pick<StartReq, "from" | "source" | "picks">, o: { task: boolean; stage: boolean; order: boolean }) {
  if (req.from === "gear" || o.task || o.stage || o.order) return undefined
  return { source: req.source ?? ("typed" as GateSource), mode: "record" as const, picks: req.picks ?? [] }
}

/** The settings the chat reads: a field missing from an older file reads as on, except the door and the one request, which are off until they are switched on. */
export const flagsFrom = (s: { askFirst?: boolean; aware?: boolean; door?: boolean; oneRequest?: boolean } | null | undefined): { askFirst: boolean; aware: boolean; door: boolean; oneRequest: boolean } => ({
  askFirst: s?.askFirst !== false,
  aware: s?.aware !== false,
  door: s?.door === true,
  oneRequest: s?.oneRequest === true,
})

/** Whether Rust will run in this repo: it is cloned here and the profile lists it (or has engine access). Else a discussion runs with no repo: a refused repo would end it in an error. */
export const usableRepo = (repo: string, local: ReadonlySet<string> | null, profile: { repos: readonly string[]; access: { engine: boolean } } | null): boolean =>
  !!local?.has(repo) && !!profile && (profile.access.engine || profile.repos.includes(repo))
