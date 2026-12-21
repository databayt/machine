// chat — the run's trace: what the gate understood, which route and model ran, the tools in order, any fallback, the cost.
// One RunTrace per reply, folded closed under it. Built from the driver's events plus the gate's result; read back by
// trace-steps.ts. Pure: no React, no IPC (node --test src/components/chat/trace-pure.test.ts).
import type { FrontNote } from "../front/types.ts"

/** A run that ended badly and gave no reason, said so in the ledger: an empty reason reads as a lost one. */
const NO_REASON = "the agent stopped without giving a reason"

/** A driver event as the trace reads it: tolerant, so an older driver's `tool` without a summary still folds. */
export interface TraceEvent {
  kind: string
  [k: string]: unknown
}

/** The parts of the gate's result the trace keeps (a `Gate`, structurally). */
export interface TraceGateInput {
  raw: string
  corrected: string
  fixes?: { from: string; to: string }[]
  dept?: string | null
  usedDept?: string
  score?: number
  margin?: number
  why?: string[]
  scores?: Record<string, number>
  sub?: string | null
  formula?: string | null
  route?: string | null
  mode?: string | null
  agent?: string | null
  lane?: string | null
  repo?: string | null
}

export interface TraceGate {
  raw: string
  corrected: string
  fixes: { from: string; to: string }[]
  dept: string | null
  usedDept: string | null
  score: number | null
  margin: number | null
  why: string[]
  scores: Record<string, number>
  sub: string | null
  formula: string | null
  route: string | null
  agent: string | null
  lane: string | null
  repo: string | null
  refineMs: number | null
}

export interface TraceRoute {
  driver: string | null
  route: string | null
  lane: string | null
  model: string | null
  effort: string | null
  agent: string | null
  permission: string | null
  dataClass: string | null
  context: string | null
}

export interface TraceTool {
  name: string
  summary: string | null
  /** When it was seen (ms), if the caller stamped events. */
  at: number | null
  /** Until the next event (ms), if both were stamped. */
  ms: number | null
}

export interface TraceUsage {
  inputTokens: number | null
  outputTokens: number | null
  costUsd: number | null
  turns: number | null
  ms: number | null
  /** How full the model's memory is, in percent. */
  context?: number | null
}

export interface RunTrace {
  gate: TraceGate | null
  /** What the front layer did for this send (its source, decision and wait), or why it was not used. Local only, like the rest of the trace. */
  front?: FrontNote | null
  /** The company context this run carried (a new chat on Claude): a short line of what it held. Null when none went. */
  aware?: string | null
  /** "Why these three": the lines `explain` wrote when the person tapped an option. */
  options: string[]
  route: TraceRoute | null
  init: { model: string | null; tools: string[]; mcp: string[] } | null
  tools: TraceTool[]
  fallbacks: { from: string; to: string; reason: string }[]
  usage: TraceUsage | null
  session: string | null
  /** `done` seen: true or false; null while running. */
  ok: boolean | null
  error: string | null
}

export function emptyTrace(): RunTrace {
  return { gate: null, options: [], route: null, init: null, tools: [], fallbacks: [], usage: null, session: null, ok: null, error: null }
}

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null)
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null)
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])

/** Fold one driver event (stamped `at`, in ms, when the caller has a clock) into the trace; returns a new trace. */
export function traceReduce(trace: RunTrace, event: TraceEvent, at?: number): RunTrace {
  let t = trace
  // The previous tool ran until now.
  if (at !== undefined && t.tools.length) {
    const last = t.tools[t.tools.length - 1]!
    if (last.ms === null && last.at !== null && event.kind !== "text") {
      t = { ...t, tools: [...t.tools.slice(0, -1), { ...last, ms: Math.max(0, at - last.at) }] }
    }
  }
  switch (event.kind) {
    case "started":
      return { ...t, session: str(event.session) ?? t.session }
    case "route":
      return {
        ...t,
        route: {
          driver: str(event.driver), route: str(event.route), lane: str(event.lane), model: str(event.model), effort: str(event.effort),
          agent: str(event.agent), permission: str(event.permission), dataClass: str(event.data_class ?? event.dataClass),
          context: str(event.context ?? event.context_lines),
        },
      }
    case "init":
      return { ...t, init: { model: str(event.model), tools: strs(event.tools), mcp: strs(event.mcp ?? event.mcp_servers) } }
    case "tool": {
      const name = str(event.name)
      if (!name) return t
      return { ...t, tools: [...t.tools, { name, summary: str(event.summary), at: at ?? null, ms: null }] }
    }
    case "fallback":
      return { ...t, fallbacks: [...t.fallbacks, { from: str(event.from) ?? "?", to: str(event.to) ?? "?", reason: str(event.reason) ?? "" }] }
    case "usage":
      return {
        ...t,
        usage: {
          inputTokens: num(event.input_tokens ?? event.inputTokens), outputTokens: num(event.output_tokens ?? event.outputTokens),
          costUsd: num(event.cost_usd ?? event.costUsd), turns: num(event.turns), ms: num(event.ms),
          ...(num(event.context_pct) === null ? {} : { context: num(event.context_pct) }),
        },
      }
    case "done":
      if (event.ok !== false) return { ...t, session: str(event.session) ?? t.session, ok: true }
      // A run that ended badly says why in its result; an error event that came first is the better reason.
      return { ...t, session: str(event.session) ?? t.session, ok: false, error: t.error || str(event.result)?.trim().slice(0, 500) || NO_REASON }
    case "error":
    case "blocked":
      return { ...t, ok: false, error: str(event.message) ?? "error" }
    default:
      return t
  }
}

/** The gate's result and the refine time (the `stages.refine` of the send), kept on the trace. */
export function traceGate(trace: RunTrace, g: TraceGateInput, refineMs: number | null = null): RunTrace {
  return {
    ...trace,
    gate: {
      raw: g.raw, corrected: g.corrected, fixes: [...(g.fixes ?? [])], dept: g.dept ?? null, usedDept: g.usedDept ?? g.dept ?? null,
      score: num(g.score), margin: num(g.margin), why: [...(g.why ?? [])], scores: { ...(g.scores ?? {}) }, sub: g.sub ?? null,
      formula: g.formula ?? null, route: g.route ?? null, agent: g.agent ?? null, lane: g.lane ?? null, repo: g.repo ?? null, refineMs,
    },
  }
}

/**
 * The front layer's note for this send, kept on the trace; null leaves the trace as it was. A stopped send ran nothing, so
 * nothing the front layer made of it was used: the note keeps what it decided and says so, and `applied` is empty.
 */
export function traceFront(trace: RunTrace, note: FrontNote | null | undefined, stopped = false): RunTrace {
  if (!note) return trace
  return { ...trace, front: stopped ? { ...note, applied: null, reason: "stopped" } : { ...note } }
}

/** The company context line of a run that carried it; empty leaves the trace as it was. */
export function traceAware(trace: RunTrace, line: string | null | undefined): RunTrace {
  return line ? { ...trace, aware: line } : trace
}

/** The "why these three" lines (`explain(options)`), kept on the trace. */
export function traceOptions(trace: RunTrace, lines: string[]): RunTrace {
  return { ...trace, options: [...lines] }
}
