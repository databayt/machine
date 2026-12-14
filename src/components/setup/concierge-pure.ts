// setup — the concierge's decisions, pure (node --test src/components/setup/concierge.test.ts): which step
// is the next card, what its one button does, where a `kun://` link goes, and how an errand to Abdout moves from
// asked to done. No React, no IPC: the page only draws what these say.
import type { Guide, Stage, StepKind, StepRequest, StepStatus, StepView } from "./types.ts"

/** The part of kun's request the card reads (the network feature's `MachineRequest`). */
export interface MachineRequestLike {
  id: string
  type: string
  workspace: string | null
  status: "pending" | "approved" | "done" | "declined" | "failed" | "unknown"
  note: string | null
  createdAt: string
}

/** The fields that say what a card does, from the step or (for a silent step the runner gave up on) its fallback. */
export interface Action {
  kind: StepKind | null
  task: string | null
  tasks: string[]
  url: string | null
  request: StepRequest | null
  deeplink: string | null
}

/** What the person is asked to do on a card, and what the one button does. */
export type CardAction =
  | { type: "task"; task: string | null; tasks: string[] }
  | { type: "request"; request: StepRequest }
  | { type: "route"; path: string }
  | { type: "open" }
  | { type: "fix" }

const OWN_SITE = "https://kun.databayt.org/"
const PERSON: StepKind[] = ["page", "request", "person"]
const TURN: StepStatus[] = ["fail", "human"]

/** The step's own card fields; a silent step that is failing or handed to a person shows its fallback's. */
export function effectiveAction(step: StepView): Action {
  const f = step.fallback
  if (step.kind === "silent" && f && TURN.includes(step.status)) {
    return { kind: f.kind, task: f.task, tasks: f.tasks, url: f.url, request: f.request, deeplink: f.deeplink }
  }
  return { kind: step.kind, task: step.task, tasks: step.tasks, url: step.url, request: step.request, deeplink: step.deeplink }
}

/** A step that needs this person now: a page, request or person step that failed or was handed over. Silent and
 *  old-catalog (no `kind`) steps never are, and a step waiting on another (`blocked`) is not yet. */
export function isCard(step: StepView, removed: readonly string[] = []): boolean {
  if (removed.includes(step.id) || !TURN.includes(step.status)) return false
  const kind = effectiveAction(step).kind
  return kind !== null && PERSON.includes(kind)
}

/** The cards in stage order (the catalog's stage list, then any other stage), catalog order inside a stage. */
export function cards(steps: readonly StepView[], stages: readonly Stage[], removed: readonly string[] = []): StepView[] {
  const rank = (id: string) => {
    const i = stages.findIndex((s) => s.id === id)
    return i < 0 ? stages.length : i
  }
  return steps
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => isCard(s, removed))
    .sort((a, b) => rank(a.s.stage) - rank(b.s.stage) || a.i - b.i)
    .map(({ s }) => s)
}

/** The one card to show: the first not put off with "Later"; null when none is left (or all were put off). */
export function nextCard(
  steps: readonly StepView[],
  stages: readonly Stage[],
  removed: readonly string[] = [],
  later: readonly string[] = [],
): StepView | null {
  return cards(steps, stages, removed).find((s) => !later.includes(s.id)) ?? null
}

/** `kun://settings/general` -> `/<lang>/settings/general/`; null for anything that is not a plain app path. */
export function deeplinkRoute(deeplink: string, lang: string): string | null {
  if (!deeplink.startsWith("kun://")) return null
  const parts = deeplink.slice("kun://".length).split("/").filter(Boolean)
  if (parts.length === 0 || !parts.every((p) => /^[a-z0-9][a-z0-9-]*$/.test(p))) return null
  return `/${lang}/${parts.join("/")}/`
}

/** The card's one button. A page with a task opens it; one with only an address opens that; a person step goes to
 *  its link (the app's own route or the system's); anything the catalog does not make clear falls back to the step's
 *  own fix, the way Setup always did. */
export function cardAction(step: StepView, lang: string): CardAction {
  const a = effectiveAction(step)
  if (a.kind === "page") {
    const tasks = [...new Set([...(a.task ? [a.task] : []), ...a.tasks])]
    if (tasks.length) return { type: "task", task: tasks[0], tasks }
    if (a.url) return { type: "task", task: null, tasks: [] }
    return { type: "fix" }
  }
  if (a.kind === "request") return a.request ? { type: "request", request: a.request } : { type: "fix" }
  if (a.kind === "person") {
    if (a.deeplink?.startsWith("kun://")) {
      const path = deeplinkRoute(a.deeplink, lang)
      return path ? { type: "route", path } : { type: "fix" }
    }
    // Our own site's pages open inside the app; anything else (a download, an OS pane) opens outside it.
    if ((a.deeplink ?? a.url)?.startsWith(OWN_SITE)) return { type: "task", task: null, tasks: [] }
    return a.deeplink || a.url ? { type: "open" } : { type: "fix" }
  }
  return { type: "fix" }
}

/** The button's words. */
export function buttonLabel(action: CardAction, isAr: boolean): string {
  const w = (en: string, ar: string) => (isAr ? ar : en)
  switch (action.type) {
    case "task":
      return w("Open the page", "افتح الصفحة")
    case "request":
      return w("Ask Abdout", "اطلب من عبدوت")
    case "route":
      return w("Open in Kun", "افتح في كُن")
    case "open":
      return w("Open", "افتح")
    default:
      return w("Show me how", "أرني الطريقة")
  }
}

const strip = (md: string) =>
  md
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*`]/g, "")
    .replace(/\s+/g, " ")
    .trim()

/** The guide's first paragraph in the person's language, plain text, at most 240 characters. Empty with no guide. */
export function guideLine(guide: Guide | null, isAr: boolean): string {
  const text = (isAr ? guide?.ar || guide?.en : guide?.en || guide?.ar) ?? ""
  const first = text.split(/\n\s*\n/).find((p) => p.trim()) ?? ""
  const line = strip(first)
  return line.length > 240 ? `${line.slice(0, 237)}...` : line
}

// ----------------------------------------------------------------------------- an errand to Abdout

export type RequestPhase = "idle" | "asking" | "waiting" | "done" | "refused" | "error"

export interface RequestState {
  phase: RequestPhase
  /** The request kun made; set from `waiting` on. */
  id: string | null
  /** `pending` (nobody has looked) or `approved` (the engine Mac is on it) while waiting. */
  status: "pending" | "approved" | null
  /** Why it was declined or failed, or what went wrong. */
  note: string
}

export type RequestEvent =
  | { t: "ask" }
  | { t: "seen"; request: MachineRequestLike | null }
  | { t: "error"; message: string }
  | { t: "retry" }

export const requestIdle: RequestState = { phase: "idle", id: null, status: null, note: "" }

/** The card's errand as a state machine: idle -> asking -> waiting(pending|approved) -> done | refused. `seen` is
 *  kun's answer to the ask or to a poll; a poll that finds nothing changes nothing. A refusal can be asked again. */
export function reduceRequest(state: RequestState, ev: RequestEvent): RequestState {
  switch (ev.t) {
    case "ask":
      return state.phase === "idle" ? { ...requestIdle, phase: "asking" } : state
    case "retry":
      return state.phase === "refused" || state.phase === "error" ? requestIdle : state
    case "error":
      return state.phase === "asking" || state.phase === "idle" ? { ...requestIdle, phase: "error", note: ev.message } : state
    case "seen": {
      const r = ev.request
      if (!r || state.phase === "done") return state
      if (r.status === "done") return { phase: "done", id: r.id, status: null, note: r.note ?? "" }
      if (r.status === "declined" || r.status === "failed") return { phase: "refused", id: r.id, status: null, note: r.note ?? r.status }
      return { phase: "waiting", id: r.id, status: r.status === "approved" ? "approved" : "pending", note: "" }
    }
  }
}

/** The request this login already has open (pending or approved) for the same errand, so a card that reopens
 *  after a restart resumes waiting instead of asking again. The newest wins. */
export function openRequestFor(list: readonly MachineRequestLike[], want: { type: string; workspace: string | null }): MachineRequestLike | null {
  const mine = list
    .filter((r) => r.type === want.type && (r.workspace ?? null) === (want.workspace ?? null) && (r.status === "pending" || r.status === "approved"))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  return mine[0] ?? null
}

/** The request with this id, from a poll's list. */
export function findRequest(list: readonly MachineRequestLike[], id: string | null): MachineRequestLike | null {
  return id ? (list.find((r) => r.id === id) ?? null) : null
}

/** The line under the button while the errand is out. */
export function requestLine(state: RequestState, isAr: boolean): string {
  const w = (en: string, ar: string) => (isAr ? ar : en)
  switch (state.phase) {
    case "asking":
      return w("Asking...", "جارٍ الطلب...")
    case "waiting":
      return state.status === "approved"
        ? w("Approved. Abdout's Mac is doing it; you'll see it tick here.", "تمت الموافقة. جهاز عبدوت ينفّذه الآن وسترى الخطوة تكتمل هنا.")
        : w("Asked Abdout. You'll see it tick here.", "أُرسل الطلب إلى عبدوت. سترى الخطوة تكتمل هنا.")
    case "done":
      return w("Done. Checking...", "تم. جارٍ الفحص...")
    case "refused":
      return state.note || w("It was not done.", "لم يتم تنفيذه.")
    case "error":
      return state.note
    default:
      return ""
  }
}

// ----------------------------------------------------------------------------- the two timers

/** How often a visible card re-checks its one step, and how often a waiting request is asked about. */
export const PROBE_EVERY_MS = 15_000
export const REQUEST_EVERY_MS = 60_000
