// chat — the trace as the page reads it: the closed fold's one line, and the full step list in the order things happened.
// Pure: no React, no IPC (node --test src/components/chat/trace-pure.test.ts).
import { FRONT, appliedText, digits, iso, reasonText, seconds, shortModel, sourceName } from "./trace-copy.ts"
import { formatElapsed } from "./activity-pure.ts"
import type { RunTrace } from "./trace-fold.ts"

const model = (t: RunTrace) => t.route?.model ?? t.init?.model ?? null

/**
 * The closed fold's one line, e.g. `tech › web · opus/high · plan · 4 tools · 12.3s`. A part that was not reported is left
 * out; `fallback: x→y` shows only when a fallback happened.
 */
export function summaryLine(t: RunTrace, isAr: boolean): string {
  const parts: string[] = []
  const dept = t.gate?.usedDept ?? t.gate?.dept ?? null
  if (dept) parts.push(t.gate?.sub ? `${dept} › ${t.gate.sub}` : dept)
  if (t.front?.applied && t.front.source) parts.push(sourceName(t.front.source, isAr))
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

/**
 * What a finished turn leaves, as Claude Code does: `Worked for 54s · Opus · bypass`. The model is the one that answered.
 * Null when the run did not say how long it took.
 */
export function workedLine(t: RunTrace, isAr: boolean): string | null {
  if (t.usage?.ms == null) return null
  const time = formatElapsed(t.usage.ms / 1000, isAr)
  const m = shortModel(t.init?.model ?? model(t))
  const parts = [isAr ? `عمل ${time}` : `Worked for ${time}`]
  if (m) parts.push(iso(m.charAt(0).toUpperCase() + m.slice(1), isAr))
  if (t.route?.permission) parts.push(iso(t.route.permission, isAr))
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
  en: { na: "not reported", gate: "Understood", fixes: "Corrected", options: "Why these options", aware: "Company context", route: "Route", routeKey: "route", model: "Model", modelKey: "model", fallback: "Fallback", usage: "Usage", error: "Error", front: "Front layer", used: "used", notUsed: "not used", asked: "decided", in: "in", out: "out", turns: "turns", tools: "tools", mcp: "mcp", effort: "effort", lane: "lane", agent: "agent", permission: "permission", data: "data", context: "context", driver: "driver", refine: "refine" },
  ar: { na: "غير متاح", gate: "الفهم", fixes: "تصحيح", options: "سبب هذه الخيارات", aware: "سياق الشركة", route: "المسار", routeKey: "المسار", model: "النموذج", modelKey: "النموذج", fallback: "بديل", usage: "الاستهلاك", error: "خطأ", front: "الطبقة الأمامية", used: "استُخدمت", notUsed: "لم تُستخدم", asked: "قرّرت", in: "دخل", out: "خرج", turns: "دورات", tools: "أدوات", mcp: "mcp", effort: "الجهد", lane: "المسار الفرعي", agent: "الوكيل", permission: "الصلاحية", data: "البيانات", context: "السياق", driver: "المشغّل", refine: "الصياغة" },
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
    const w = FRONT[isAr ? "ar" : "en"]
    const who = f.source ? iso(sourceName(f.source, isAr), isAr && f.source !== "local") : null
    const bits = [who, f.kind ? `${s.asked}: ${w.kind[f.kind] ?? iso(f.kind, isAr)}` : null, f.applied ? `${s.used}: ${appliedText(f.applied, f.briefMs, isAr)}` : null, f.reason ? `${s.notUsed}: ${reasonText(f.reason, isAr)}` : null].filter(Boolean)
    out.push({ label: s.front, detail: bits.join(" · ") || s.na, ...(f.ms !== null ? { ms: f.ms } : {}), kind: "gate" })
  }
  if (t.aware) out.push({ label: s.aware, detail: t.aware, kind: "gate" })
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
