// chat — the run's trace: what the gate understood, which route and model ran, the tools in order, any fallback, the cost.
// One RunTrace per reply, folded closed under it. Built from the driver's events plus the gate's result.
// Pure: no React, no IPC (node --test src/components/chat/trace-pure.test.ts).
import type { FrontNote } from "../front/types.ts"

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
}

export interface RunTrace {
  gate: TraceGate | null
  /** What the front layer did for this send (its source, decision and wait), or why it was not used. Local only, like the rest of the trace. */
  front?: FrontNote | null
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
        },
      }
    case "done":
      return { ...t, session: str(event.session) ?? t.session, ok: event.ok === false ? false : true }
    case "error":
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

/** The front layer's note for this send, kept on the trace; null leaves the trace as it was. */
export function traceFront(trace: RunTrace, note: FrontNote | null | undefined): RunTrace {
  return note ? { ...trace, front: { ...note } } : trace
}

/** The "why these three" lines (`explain(options)`), kept on the trace. */
export function traceOptions(trace: RunTrace, lines: string[]): RunTrace {
  return { ...trace, options: [...lines] }
}

// ---- display ----------------------------------------------------------------------------------------

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩"
const digits = (s: string, isAr: boolean) => (isAr ? s.replace(/\d/g, (d) => AR_DIGITS[Number(d)]!).replace(/\./g, "٫") : s)

/** `claude-opus-5-5` -> `opus`; anything else as it is. */
export function shortModel(m: string | null): string | null {
  if (!m) return null
  const hit = m.match(/opus|sonnet|haiku|fable/i)
  return hit ? hit[0].toLowerCase() : m
}

/** `haiku` -> `Haiku`. */
const sourceName = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

const seconds = (ms: number, isAr: boolean) => digits(`${(ms / 1000).toFixed(1)}`, isAr) + (isAr ? "ث" : "s")

const model = (t: RunTrace) => t.route?.model ?? t.init?.model ?? null

/**
 * The closed fold's one line, e.g. `tech › web · opus/high · plan · 4 tools · 12.3s`. A part that was not reported is left
 * out; `fallback: x→y` shows only when a fallback happened.
 */
export function summaryLine(t: RunTrace, isAr: boolean): string {
  const parts: string[] = []
  const dept = t.gate?.usedDept ?? t.gate?.dept ?? null
  if (dept) parts.push(t.gate?.sub ? `${dept} › ${t.gate.sub}` : dept)
  if (t.front?.applied && t.front.source) parts.push(sourceName(t.front.source))
  const m = shortModel(model(t))
  const eff = t.route?.effort
  if (m) parts.push(eff ? `${m}/${eff}` : m)
  const route = t.route?.route ?? t.gate?.route ?? null
  if (route) parts.push(route)
  if (t.tools.length) {
    const n = t.tools.length
    parts.push(isAr ? `${digits(String(n), true)} ${n === 1 ? "أداة" : "أدوات"}` : `${n} ${n === 1 ? "tool" : "tools"}`)
  }
  if (t.usage?.ms != null) parts.push(seconds(t.usage.ms, isAr))
  if (t.fallbacks.length) {
    const f = t.fallbacks[t.fallbacks.length - 1]!
    parts.push(`${isAr ? "بديل" : "fallback"}: ${f.from}→${f.to}`)
  }
  if (t.ok === false) parts.push(isAr ? "فشل" : "failed")
  return parts.join(" · ")
}

export interface TraceStep {
  label: string
  detail: string
  ms?: number
  kind: "gate" | "route" | "model" | "tool" | "fallback" | "usage" | "error"
}

const L = {
  en: { na: "not reported", gate: "Understood", fixes: "Corrected", options: "Why these options", route: "Route", routeKey: "route", model: "Model", modelKey: "model", fallback: "Fallback", usage: "Usage", error: "Error", front: "Front layer", used: "used", notUsed: "not used", asked: "decided", in: "in", out: "out", turns: "turns", tools: "tools", mcp: "mcp", effort: "effort", lane: "lane", agent: "agent", permission: "permission", data: "data", context: "context", driver: "driver", refine: "refine" },
  ar: { na: "غير متاح", gate: "الفهم", fixes: "تصحيح", options: "سبب هذه الخيارات", route: "المسار", routeKey: "المسار", model: "النموذج", modelKey: "النموذج", fallback: "بديل", usage: "الاستهلاك", error: "خطأ", front: "الطبقة الأمامية", used: "استُخدمت", notUsed: "لم تُستخدم", asked: "قرّرت", in: "دخل", out: "خرج", turns: "دورات", tools: "أدوات", mcp: "mcp", effort: "الجهد", lane: "المسار الفرعي", agent: "الوكيل", permission: "الصلاحية", data: "البيانات", context: "السياق", driver: "المشغّل", refine: "الصياغة" },
} as const

/** The full step list, in the order things happened. Missing fields read "not reported". */
export function steps(t: RunTrace, isAr = false): TraceStep[] {
  const s = isAr ? L.ar : L.en
  const out: TraceStep[] = []
  const g = t.gate
  if (g) {
    const bits = [
      g.usedDept ? `${g.usedDept}${g.sub ? ` › ${g.sub}` : ""}` : null,
      g.formula ? `formula ${g.formula}` : null,
      g.route ? `route ${g.route}` : null,
      g.score !== null ? `score ${g.score}` : null,
    ].filter(Boolean)
    out.push({ label: s.gate, detail: bits.length ? bits.join(" · ") : s.na, ...(g.refineMs !== null ? { ms: g.refineMs } : {}), kind: "gate" })
    if (g.fixes.length) out.push({ label: s.fixes, detail: g.fixes.map((f) => `${f.from}→${f.to}`).join(", "), kind: "gate" })
  }
  const f = t.front
  if (f) {
    const who = f.source ? sourceName(f.source) : null
    const bits = [who, f.kind ? `${s.asked} ${f.kind}` : null, f.applied ? `${s.used}: ${f.applied}` : null, f.reason ? `${s.notUsed}: ${f.reason}` : null, f.briefMs !== null ? `brief ${Math.round(f.briefMs)}ms` : null].filter(Boolean)
    out.push({ label: s.front, detail: bits.join(" · ") || s.na, ...(f.ms !== null ? { ms: f.ms } : {}), kind: "gate" })
  }
  if (t.options.length) out.push({ label: s.options, detail: t.options.join("\n"), kind: "gate" })
  const r = t.route
  if (r) {
    const f = (k: string, v: string | null) => `${k}: ${v ?? s.na}`
    out.push({
      label: s.route,
      detail: [f(s.driver, r.driver), f(s.routeKey, r.route), f(s.lane, r.lane), f(s.agent, r.agent), f(s.permission, r.permission), f(s.data, r.dataClass), f(s.context, r.context)].join(" · "),
      kind: "route",
    })
  }
  if (r || t.init) {
    const m = model(t)
    const bits = [`${s.modelKey}: ${m ?? s.na}`, `${s.effort}: ${r?.effort ?? s.na}`]
    if (t.init) bits.push(`${s.tools}: ${t.init.tools.length}`, `${s.mcp}: ${t.init.mcp.length}`)
    out.push({ label: s.model, detail: bits.join(" · "), kind: "model" })
  }
  for (const tool of t.tools) out.push({ label: tool.name, detail: tool.summary ?? s.na, ...(tool.ms !== null ? { ms: tool.ms } : {}), kind: "tool" })
  for (const f of t.fallbacks) out.push({ label: s.fallback, detail: `${f.from} → ${f.to}${f.reason ? `: ${f.reason}` : ""}`, kind: "fallback" })
  if (t.usage) {
    const u = t.usage
    const n = (v: number | null, fmt: (x: number) => string = String) => (v === null ? s.na : fmt(v))
    out.push({
      label: s.usage,
      detail: [`${s.in} ${n(u.inputTokens)}`, `${s.out} ${n(u.outputTokens)}`, `$ ${n(u.costUsd, (x) => x.toFixed(4))}`, `${s.turns} ${n(u.turns)}`].join(" · "),
      ...(u.ms !== null ? { ms: u.ms } : {}),
      kind: "usage",
    })
  }
  if (t.error) out.push({ label: s.error, detail: t.error, kind: "error" })
  return out
}
