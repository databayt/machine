// front — the chat door's decisions (machine#311): what is sent to kun's `talk`, what its reply means for the chat, and the text
// the work starts from. Pure: no React, no IPC (node --test src/components/front/door.test.ts).

/** What one door turn holds: enough to go on with no network. `ask` is the agreed text, on the turn that opened the plan. */
export interface DoorState {
  goal: string
  facts: string[]
  dept: string | null
  /** The question this turn asked ("" when it asked none). */
  question: string
  ms: number
  ask?: string
  /** The request was spoken, at least in part. */
  voice?: boolean
}

export interface DoorTalk {
  next: "chat" | "run" | "ask" | "ready"
  say: string
  goal: string
  dept: string | null
  facts: string[]
  question: string
  options: string[]
}
export type DoorReply = { ok: false; reason: string; ms: number } | { ok: true; talk: DoorTalk; ms: number }

/** The part of a transcript turn the door reads. */
export interface DoorTurn {
  role: "user" | "assistant"
  text: string
  front?: string
  command?: boolean
  door?: DoorState
  answers?: readonly { question: string; answer: string }[]
}

export interface Said {
  who: "person" | "kun"
  text: string
}

/** The most questions before a plan. */
export const ASK_MAX = 3
/** kun refuses a longer message; one that long is a full request already. */
export const DOOR_TEXT_MAX = 2000

const ARABIC = /[\u0600-\u06FF]/

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()) : [])

/** The Rust reply as the page may rely on it: an unexpected shape is a failure, never a half-answer. */
export function saneTalk(v: unknown): DoorReply {
  const r = v as { ok?: unknown; reason?: unknown; ms?: unknown; talk?: Record<string, unknown> } | null
  const ms = typeof r?.ms === "number" && Number.isFinite(r.ms) ? r.ms : 0
  const bad = (reason: string): DoorReply => ({ ok: false, reason, ms })
  if (!r || typeof r !== "object") return bad("bad_reply")
  if (r.ok !== true) return bad(typeof r.reason === "string" && r.reason ? r.reason : "bad_reply")
  const t = r.talk
  const next = t?.next
  if (!t || (next !== "chat" && next !== "run" && next !== "ask" && next !== "ready") || typeof t.say !== "string") return bad("bad_reply")
  const text = (x: unknown): string => (typeof x === "string" ? x.trim() : "")
  return { ok: true, ms, talk: { next, say: t.say.trim(), goal: text(t.goal), dept: text(t.dept) || null, facts: strings(t.facts), question: text(t.question), options: strings(t.options) } }
}

/** The conversation at the door: what was said since the last plan was opened, without commands. */
export function thread<T extends DoorTurn>(all: readonly T[]): T[] {
  const from = all.findLastIndex((m) => m.front === "split") + 1
  return all.slice(from).filter((m) => m.front === "answer" && !m.command)
}

const answersText = (a: NonNullable<DoorTurn["answers"]>): string => a.map((x) => x.answer).join(", ")

/** The turns as kun reads them: a question is part of what Kun said even when the card draws it. */
export function saidOf(all: readonly DoorTurn[]): Said[] {
  return thread(all)
    .map((m): Said => {
      if (m.role === "user") return { who: "person", text: m.answers?.length ? answersText(m.answers) : m.text }
      const q = m.door?.question ?? ""
      return { who: "kun", text: q && !m.text.includes(q) ? `${m.text}\n${q}`.trim() : m.text }
    })
    .filter((s) => !!s.text.trim())
}

export const askedOf = (all: readonly DoorTurn[]): number => thread(all).filter((m) => !!m.door?.question).length

/** The last door turn that named a goal: what "Just start" and a failed call go on with. */
export const heldOf = (all: readonly DoorTurn[]): DoorState | null => thread(all).findLast((m) => !!m.door?.goal)?.door ?? null

/** What the person said, in order: a pressed answer keeps its question, or "Yes" would mean nothing. */
export function wordsOf(all: readonly DoorTurn[]): string[] {
  const talk = thread(all)
  // Small talk before the request ("hey") is not the request: it would name the formula and be sent as the work.
  return talk
    .slice(talk.findLastIndex((m) => !!m.door && !m.door.goal) + 1)
    .filter((m) => m.role === "user")
    .flatMap((m) => (m.answers?.length ? m.answers.map((a) => `${a.question} ${a.answer}`) : [m.text]))
    .map((w) => w.trim())
    .filter(Boolean)
}

export type DoorNext =
  /** Today's path, with the person's own words. `skip`: the first message was read already, it is not read twice. */
  | { kind: "pass"; skip: boolean; small?: boolean }
  | { kind: "say"; state: DoorState }
  | { kind: "go"; state: DoorState }

/** Departments with a production line of their own: agreed work that no formula named starts there, by the department's own words for it. */
const LINES: Record<string, { en: string; ar: string }> = { video: { en: "new video", ar: "فيديو جديد" } }

/** The words that open the department's line for what was agreed, or null when it has none and a plan is made instead. */
export function lineWords(dept: string | null, words: readonly string[]): string | null {
  const line = dept ? LINES[dept] : undefined
  return line ? [ARABIC.test(words[0] ?? "") ? line.ar : line.en, ...words].join("\n") : null
}

/** The formulas that plan a new job from nothing. A request the door calls small and clear is done, not planned. */
export const plansOnly = (formula: string): boolean => formula.endsWith(".lane.plan")

/** What a reply means here. Nothing is ever lost: with no goal yet the words go on as they always did, else the work starts from what is known. */
export function decide(reply: DoorReply, held: DoorState | null, asked: number): DoorNext {
  if (!reply.ok) return held ? { kind: "go", state: held } : { kind: "pass", skip: reply.reason === "timeout" }
  const t = reply.talk
  const state: DoorState = { goal: t.goal, facts: t.facts, dept: t.dept, question: "", ms: reply.ms }
  if (t.next === "chat") return { kind: "say", state: held ? { ...held, question: "", ms: reply.ms } : { ...state, goal: "", facts: [] } }
  if (t.next === "run" && !held) return { kind: "pass", skip: true, small: true }
  if (t.next === "ask" && t.question && asked < ASK_MAX) return { kind: "say", state: { ...state, question: t.question } }
  if (!state.goal) return held ? { kind: "go", state: held } : { kind: "pass", skip: true }
  return { kind: "go", state }
}

/** The agreed request: the goal, the facts, then the person's own words, which win where they differ. Written in the person's language. */
export function agreed(state: Pick<DoorState, "goal" | "facts">, words: readonly string[]): string {
  const ar = ARABIC.test(words[0] ?? state.goal)
  const list = (head: string, rows: readonly string[]): string => (rows.length ? `\n\n${head}\n${rows.map((r) => `- ${r.replace(/\s*\n\s*/g, " ")}`).join("\n")}` : "")
  return `${state.goal}${list(ar ? "التفاصيل:" : "Details:", state.facts)}${list(ar ? "بكلماتي:" : "In my own words:", words)}`
}

/** The same without the goal, for a formula's prompt, which states its own. */
export const agreedNote = (state: Pick<DoorState, "facts">, words: readonly string[]): string => agreed({ goal: "", facts: state.facts }, words)
