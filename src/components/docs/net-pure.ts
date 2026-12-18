// docs/net-pure — the road of one message through the chat network: `walk` takes what is true of a message (its door, its place, its
// words, the picks) and says which nodes it lights and why. The rules are the send path's own (chat/chat-submit.ts, chat/chat-route.ts,
// chat/use-chat-send.ts, gate/prepare.rs, front/stage.rs, chat/ask.rs, chat/fallback.rs), each told once here. No React.
// (node --test src/components/docs/net-pure.test.ts)
import type { Text } from "./config.ts"
import { actionOf, tabOf } from "./net-offers.ts"
import { after } from "./net-run.ts"
import { before } from "./net-words.ts"
import { deptOf } from "./stations/net-scene.ts"
import { NET } from "./stations/net-layers.ts"

export type Door = "type" | "hold" | "live" | "option" | "newtab" | "command" | "stage"
export type Agent = "kun" | "codex" | "opencode" | "agy" | "hermes" | "seat"
export type Model = "opus" | "sonnet" | "haiku"
export type Effort = "low" | "medium" | "high"
export type Route = "plan" | "do" | "quick" | "workflow"
/**
 * What the words are: `open` leaves the gate something to ask, `placed` names a department and one of its ready requests, `loose` is few
 * or vague words, `formula` matches a ready request before the gate, `skill` is a typed /skill.
 */
export type Words = "open" | "placed" | "loose" | "talk" | "several" | "formula" | "skill"

export interface Case {
  door: Door
  dept: string
  repo: string | null
  sub: string | null
  block: string | null
  /** The quick action tapped on the home screen, when the door is "option". */
  action: string | null
  /** The gear's open tab, and the choices changed in it by their key. */
  tab: string | null
  picks: Record<string, string>
  /** A first message, or a reply in a running chat. */
  first: boolean
  words: Words
  /** The lane of the words; null when nothing names one. */
  lane: string | null
  /** The words did not settle it: the reader named the lane. */
  laneRead: boolean
  agent: Agent
  /** Picked by the person; null leaves it to the lane. */
  route: Route | null
  model: Model | null
  effort: Effort | null
  free: boolean
  long: boolean
  /** A client's record is in the chat. */
  record: boolean
  /** `mid`: the usage limit comes in the middle of the work. */
  claude: "ready" | "limit" | "mid"
  /** Haiku can answer. */
  haiku: boolean
  /** What Settings holds now: a fixed model, and the model and effort saved per lane. Absent: as a new computer. */
  saved?: { pin: Model | null; lanes: Record<string, { model: Model | null; effort: Effort | null }> }
  /** Other nodes of "While you write" and "Where you are" it uses: write:at, scene:attach … */
  uses: string[]
}

export const CASE: Case = { door: "type", dept: "marketing", repo: null, sub: null, block: null, action: null, tab: null, picks: {}, first: true, words: "open", lane: "write", laneRead: false, agent: "kun", route: null, model: null, effort: null, free: false, long: false, record: false, claude: "ready", haiku: true, uses: [] }

export interface Lit {
  id: string
  why: Text
  /** What it was set to, in two or three words: "Opus", "high". */
  value?: Text
  /** 0 to 1: how strongly it was chosen. A real score when there is one; 1 for a plain yes; lower for what only stands by. */
  weight: number
}
export interface Walk {
  lit: Lit[]
  /** It ended before any agent started, or it waits. */
  stopped: boolean
}

/** Private work: the department's, or a client's record in the chat. */
export const isPrivate = (c: Case): boolean => c.record || deptOf(c.dept).priv

/** What the controls cannot be at once, put right: a tapped option and the New tab bring a ready request, a block needs its repo. */
export function settle(c: Case): Case {
  const d = deptOf(c.dept)
  const repo = c.repo && d.repos.includes(c.repo) ? c.repo : null
  const here: Case = { ...c, repo, sub: c.sub && d.subs.some((s) => s.id === c.sub) ? c.sub : null, block: repo ? c.block : null }
  const action = c.door === "option" ? actionOf(here) : undefined
  const tab = tabOf(here)
  const ready = c.door === "option" || c.door === "newtab"
  // An action with only a prompt goes through the gate, as typed words do; the others bring a ready request.
  const typed = action?.kind === "prompt"
  return {
    ...here,
    action: action?.id ?? null,
    tab: tab?.id ?? null,
    picks: tab ? c.picks : {},
    first: ready ? true : c.first,
    words: !ready ? c.words : typed ? "open" : "formula",
    // A ready request and a stage start their own run: Long holds only what is typed or spoken.
    long: c.long && !ready && c.door !== "stage",
    route: c.route === "workflow" && c.dept !== "video" ? null : c.route,
  }
}

export class Road {
  lit: Lit[] = []
  stopped = false
  add(id: string, en: string, ar: string, more: { value?: Text; weight?: number } = {}): void {
    if (!this.lit.some((l) => l.id === id)) this.lit.push({ id, why: { en, ar }, weight: 1, ...more })
  }
  stop(en: string, ar: string): void {
    this.stopped = true
    this.add("end:stop", en, ar)
  }
}

const ORDER = new Map(NET.flatMap((l) => l.nodes).map((n, i) => [n.id, i]))

export function walk(raw: Case): Walk {
  const c = settle(raw)
  const r = new Road()
  if (before(c, r)) after(c, r)
  return { lit: r.lit.sort((a, b) => ORDER.get(a.id)! - ORDER.get(b.id)!), stopped: r.stopped }
}
