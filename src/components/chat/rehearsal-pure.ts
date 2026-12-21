// chat — a rehearsal: messages the chat sends by itself in a developer's build (rehearse.rs), and what is kept of each.
import type { Message } from "./message.ts"

export interface Step {
  text: string
  /** The department to be in; the one the app is in otherwise. */
  dept?: string
  /** The target to pick for this chat first (`agent:codex`). */
  target?: string
  source?: "typed" | "voice"
  /** Goes on in the chat of the step before it. */
  reply?: boolean
  /** Seconds it may take (240). */
  limit?: number
}

/** The file's rows that can be sent. */
export function stepsOf(list: unknown): Step[] {
  return Array.isArray(list) ? list.filter((s): s is Step => typeof s?.text === "string" && s.text.trim() !== "") : []
}

/** The step's turns are over: something answered it and nothing runs. `from` is how many messages there were before it. */
export function isOver(messages: Message[], from: number, busy: boolean): boolean {
  const last = messages[messages.length - 1]
  return !busy && messages.length > from && last?.role === "assistant" && !last.streaming
}

/** One line of the log: how the message ran, and the start of what came back. */
export function outcomeOf(step: Step, messages: Message[], from: number, times: { first: number | null; all: number; cut: boolean }): Record<string, unknown> {
  const turns = messages.slice(from)
  const last = turns.filter((m) => m.role === "assistant").pop()
  const t = last?.trace
  return {
    ...step,
    ok: !!last && !last.error && !last.blocked && !times.cut && (last.local || t?.ok !== false),
    cut: times.cut,
    firstMs: times.first,
    ms: times.all,
    reply: (last?.text ?? "").slice(0, 600),
    letters: last?.text.length ?? 0,
    error: last?.error ?? null,
    blocked: last?.blocked ?? null,
    asked: last?.asked?.length ?? 0,
    front: last?.front ?? null,
    formula: last?.formula ?? null,
    gate: t?.gate ?? null,
    route: t?.route ?? null,
    model: t?.init?.model ?? null,
    fallbacks: t?.fallbacks ?? [],
    tools: t?.tools.map((x) => x.name) ?? [],
    session: t?.session ?? null,
  }
}
