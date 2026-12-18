// chat — a turn as it happened: text and tool calls in order, each call with what it returned. The driver's events fold
// into this list; rows-pure.ts reads it back as the rows drawn. Pure: node --test src/components/chat/parts.test.ts
import type { Event } from "../driver/types.ts"

export interface TextPart {
  kind: "text"
  text: string
  /** Still being written: the finished block replaces it. */
  draft?: boolean
}

export interface ToolPart {
  kind: "tool"
  /** Null when the driver names none: such a call ends when the next thing arrives. */
  id: string | null
  /** The agent call this step belongs to. */
  parent: string | null
  name: string
  summary: string | null
  /** `off`: the run ended before it answered. */
  state: "run" | "ok" | "fail" | "off"
  preview: string
  lines: number
  diff: boolean
}

export type Part = TextPart | ToolPart

const settled = (parts: readonly Part[], state: "ok" | "off", all: boolean): Part[] =>
  parts.map((p) => (p.kind === "tool" && p.state === "run" && (all || p.id === null) ? { ...p, state } : p))

/** The parts without the block being written. */
const withoutDraft = (parts: readonly Part[]): Part[] => {
  const last = parts.at(-1)
  return last?.kind === "text" && last.draft ? parts.slice(0, -1) : [...parts]
}

/** One driver event folded in. An event that changes nothing here returns the same list. */
export function foldPart(parts: readonly Part[], e: Event): readonly Part[] {
  switch (e.kind) {
    case "delta": {
      const last = parts.at(-1)
      if (last?.kind === "text" && last.draft) return [...parts.slice(0, -1), { ...last, text: last.text + e.text }]
      return [...settled(parts, "ok", false), { kind: "text", text: e.text, draft: true }]
    }
    case "text":
      return [...settled(withoutDraft(parts), "ok", false), { kind: "text", text: e.text }]
    case "tool":
      return [
        ...settled(parts, "ok", false),
        { kind: "tool", id: e.id ?? null, parent: e.parent ?? null, name: e.name, summary: e.summary ?? null, state: "run", preview: "", lines: 0, diff: false },
      ]
    case "toolresult":
      return parts.map((p) => (p.kind === "tool" && p.id === e.id ? { ...p, state: e.ok ? "ok" : "fail", preview: e.preview, lines: e.lines, diff: e.diff } : p))
    case "done":
      return settled(parts, e.ok ? "ok" : "off", true)
    case "error":
    case "blocked":
      return settled(parts, "off", true)
    default:
      return parts
  }
}

/** What was written before the run was cut, so a stopped turn keeps it. */
export function draftText(parts: readonly Part[] | undefined): string {
  const last = parts?.at(-1)
  return last?.kind === "text" && last.draft ? last.text : ""
}

/** The finished turn: every text passed through `clean` (its closing blocks and markers leave), the empty ones dropped. */
export function finishParts(parts: readonly Part[], clean: (text: string) => string): Part[] {
  return parts.flatMap((p): Part[] => {
    if (p.kind === "tool") return [p]
    const text = clean(p.text)
    return text.trim() ? [{ kind: "text", text }] : []
  })
}

/** A turn whose run is over, however it ended: nothing in it is still running. */
export function closeTurn<T extends { tools: string[]; live: string | null; parts?: readonly Part[] }>(m: T, ok: boolean): T & { streaming: false } {
  const end: Event = { kind: "done", session: null, ok, result: null }
  return { ...m, streaming: false, tools: m.live ? [...m.tools, m.live] : m.tools, live: null, ...(m.parts ? { parts: foldPart(m.parts, end) } : {}) }
}

/** Output tokens so far, the way Claude Code guesses them while it streams: four characters each. */
export function roughTokens(parts: readonly Part[] | undefined): number {
  let chars = 0
  for (const p of parts ?? []) if (p.kind === "text") chars += p.text.length
  return Math.round(chars / 4)
}

/** The turn's plan was accepted while it ran, and the turn went on to do it: nothing is left to accept. */
export const planAccepted = (parts: readonly Part[] | undefined): boolean => !!parts?.some((p) => p.kind === "tool" && p.name === "ExitPlanMode" && p.state === "ok")
