// chat — a rehearsal: messages the chat sends by itself in a developer's build (rehearse.rs), and what is kept of each.
import type { Message } from "./message.ts"

export interface Step {
  text: string
  /** The department to be in; the one the app is in otherwise. */
  dept?: string
  /** The target to pick for this chat first (`agent:codex`). */
  target?: string
  source?: "typed" | "voice"
  /** Nothing is sent: the plan of this parent issue (`kun#9`) has ended, and `text` is what it was asked. */
  ended?: string
  /** Goes on in the chat of the step before it. */
  reply?: boolean
  /** Buttons to press as they come up, in order: their words, or `option:2` for a question's second choice (rehearsal-press.ts). */
  press?: string[]
  /** Pressed every time it comes up once `press` is done: "Deny" ends the steps nobody asked for. */
  always?: string
  /** Seconds it may take (240). */
  limit?: number
}

/** The file's rows that can be sent. */
export function stepsOf(list: unknown): Step[] {
  return Array.isArray(list) ? list.filter((s): s is Step => typeof s?.text === "string" && s.text.trim() !== "") : []
}

/** A button that never came up is given this long after the turn has ended. */
export const PRESS_WAIT_MS = 10_000

/** Whether the step is finished: its turn is over, and every button was pressed or has had its time. After a press the work may take a moment to begin. `quiet` is the time since the last press or the turn's end. */
export const isDone = (over: boolean, left: number, quiet: number, pressed = false): boolean => over && quiet > (left > 0 ? PRESS_WAIT_MS : pressed ? 5000 : 700)

/** The step's turns are over: something answered it and nothing runs. `from` is how many messages there were before it. */
export function isOver(messages: Message[], from: number, busy: boolean): boolean {
  const last = messages[messages.length - 1]
  return !busy && messages.length > from && last?.role === "assistant" && !last.streaming
}

/** One line of the log: how the message ran, and the start of what came back. */
export function outcomeOf(step: Step, messages: Message[], from: number, times: { first: number | null; all: number; cut: boolean; pressed?: { name: string; ms: number }[]; missed?: string[] }): Record<string, unknown> {
  const turns = messages.slice(from)
  const last = turns.filter((m) => m.role === "assistant").pop()
  const t = last?.trace
  return {
    ...step,
    ok: !!last && !last.error && !last.blocked && !times.cut && !times.missed?.length && (last.local || t?.ok !== false),
    cut: times.cut,
    firstMs: times.first,
    ms: times.all,
    reply: (last?.text ?? "").slice(0, 600),
    letters: last?.text.length ?? 0,
    error: last?.error ?? null,
    blocked: last?.blocked ?? null,
    asked: last?.asked?.length ?? 0,
    front: last?.front ?? null,
    door: turns.filter((m) => m.door).map((m) => ({ ms: m.door!.ms, goal: m.door!.goal, question: m.door!.question, say: m.text.slice(0, 200) })),
    pressed: times.pressed ?? [],
    missed: times.missed ?? [],
    formula: last?.formula ?? null,
    gate: t?.gate ?? null,
    route: t?.route ?? null,
    model: t?.init?.model ?? null,
    fallbacks: t?.fallbacks ?? [],
    tools: t?.tools.map((x) => x.name) ?? [],
    session: t?.session ?? null,
  }
}
