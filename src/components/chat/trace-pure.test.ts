// node --test src/components/chat/trace-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { emptyTrace, shortModel, steps, summaryLine, traceFront, traceGate, traceOptions, traceReduce, type TraceEvent } from "./trace-pure.ts"

// A recorded run: the gate picked tech › web, the driver routed to opus/high in plan, four tools, one fallback, usage.
const events: [TraceEvent, number][] = [
  [{ kind: "started", session: "s-1" }, 1000],
  [{ kind: "route", driver: "claude", route: "plan", lane: "judge", model: "claude-opus-5-5", effort: "high", agent: "tech", permission: "plan", data_class: "own", context: "tech kun web" }, 1010],
  [{ kind: "init", model: "claude-opus-5-5", tools: ["Read", "Edit", "Bash"], mcp: ["kun"] }, 1200],
  [{ kind: "text", text: "Looking" }, 1500],
  [{ kind: "tool", name: "Read", summary: "src/app/page.tsx" }, 2000],
  [{ kind: "tool", name: "Grep", summary: "TODO" }, 3000],
  [{ kind: "fallback", from: "opus", to: "sonnet", reason: "rate limit" }, 3500],
  [{ kind: "tool", name: "Edit" }, 4000], // the old shape: no summary
  [{ kind: "tool", name: "Bash", summary: "pnpm test" }, 6000],
  [{ kind: "usage", input_tokens: 1200, output_tokens: 340, cost_usd: 0.0421, turns: 3, ms: 12300 }, 13300],
  [{ kind: "done", session: "s-1", ok: true, result: "ok" }, 13310],
]
const gate = {
  raw: "deplyo hogwrts web", corrected: "deploy hogwarts web", fixes: [{ from: "deplyo", to: "deploy" }], dept: "tech", usedDept: "tech",
  score: 7, margin: 4, why: ["kw:tech"], scores: { tech: 7, video: 1 }, sub: "web", formula: "tech.deploy", route: "plan",
}
const record = () => {
  let t = traceGate(emptyTrace(), gate, 850)
  t = traceOptions(t, ["1. Deploy (tech.deploy) · 8.0 · sub: web"])
  for (const [e, at] of events) t = traceReduce(t, e, at)
  return t
}

test("the reducer assembles a trace from a recorded event stream", () => {
  const t = record()
  assert.equal(t.session, "s-1")
  assert.equal(t.ok, true)
  assert.equal(t.error, null)
  assert.deepEqual(t.route, { driver: "claude", route: "plan", lane: "judge", model: "claude-opus-5-5", effort: "high", agent: "tech", permission: "plan", dataClass: "own", context: "tech kun web" })
  assert.deepEqual(t.init, { model: "claude-opus-5-5", tools: ["Read", "Edit", "Bash"], mcp: ["kun"] })
  assert.deepEqual(t.tools.map((x) => [x.name, x.summary]), [["Read", "src/app/page.tsx"], ["Grep", "TODO"], ["Edit", null], ["Bash", "pnpm test"]])
  assert.deepEqual(t.fallbacks, [{ from: "opus", to: "sonnet", reason: "rate limit" }])
  assert.deepEqual(t.usage, { inputTokens: 1200, outputTokens: 340, costUsd: 0.0421, turns: 3, ms: 12300 })
  assert.equal(t.gate?.refineMs, 850)
  assert.equal(t.gate?.sub, "web")
})

test("a tool runs until the next event; the last one until usage", () => {
  const t = record()
  assert.deepEqual(t.tools.map((x) => x.ms), [1000, 500, 2000, 7300])
})

test("the reducer is pure and tolerant", () => {
  const a = emptyTrace()
  const b = traceReduce(a, { kind: "tool", name: "Read" })
  assert.equal(a.tools.length, 0)
  assert.equal(b.tools[0]!.at, null, "no clock, no times")
  assert.equal(traceReduce(b, { kind: "text", text: "x" }), b, "text changes nothing")
  assert.equal(traceReduce(b, { kind: "mystery" }), b)
  assert.equal(traceReduce(b, { kind: "tool" }), b, "a nameless tool is ignored")
  const e = traceReduce(b, { kind: "error", message: "boom" })
  assert.equal(e.ok, false)
  assert.equal(e.error, "boom")
  assert.equal(traceReduce(b, { kind: "done", session: null, ok: false, result: null }).ok, false)
  assert.equal(traceReduce(b, { kind: "usage" }).usage?.costUsd, null)
})

test("summary line: dept › sub · model/effort · route · tools · seconds · fallback", () => {
  assert.equal(summaryLine(record(), false), "tech › web · opus/high · plan · 4 tools · 12.3s · fallback: opus→sonnet")
  const noFall = record()
  assert.equal(summaryLine({ ...noFall, fallbacks: [] }, false), "tech › web · opus/high · plan · 4 tools · 12.3s")
})

test("summary line in Arabic uses Arabic digits", () => {
  assert.equal(summaryLine({ ...record(), fallbacks: [] }, true), "tech › web · opus/high · plan · ٤ أدوات · ١٢٫٣ث")
  assert.match(summaryLine(record(), true), /بديل: opus→sonnet$/)
})

test("summary line leaves out what was not reported and handles one tool", () => {
  assert.equal(summaryLine(emptyTrace(), false), "")
  let t = traceReduce(emptyTrace(), { kind: "tool", name: "Read" })
  assert.equal(summaryLine(t, false), "1 tool")
  t = traceReduce(t, { kind: "error", message: "x" })
  assert.equal(summaryLine(t, false), "1 tool · failed")
  const noEffort = traceReduce(emptyTrace(), { kind: "route", driver: "codex", model: "gpt-5" })
  assert.equal(summaryLine(noEffort, false), "gpt-5")
})

test("steps run in order: gate, corrections, options, route, model, tools, fallback, usage", () => {
  const s = steps(record())
  assert.deepEqual(s.map((x) => x.kind), ["gate", "gate", "gate", "route", "model", "tool", "tool", "tool", "tool", "fallback", "usage"])
  assert.equal(s[0]!.detail, "tech › web · formula tech.deploy · route plan · score 7")
  assert.equal(s[0]!.ms, 850)
  assert.equal(s[1]!.detail, "deplyo→deploy")
  assert.equal(s[2]!.detail, "1. Deploy (tech.deploy) · 8.0 · sub: web")
  assert.match(s[3]!.detail, /driver: claude · route: plan · lane: judge · agent: tech · permission: plan · data: own/)
  assert.equal(s[4]!.detail, "model: claude-opus-5-5 · effort: high · tools: 3 · mcp: 1")
  assert.deepEqual(s.filter((x) => x.kind === "tool").map((x) => [x.label, x.detail, x.ms]), [["Read", "src/app/page.tsx", 1000], ["Grep", "TODO", 500], ["Edit", "not reported", 2000], ["Bash", "pnpm test", 7300]])
  assert.equal(s[9]!.detail, "opus → sonnet: rate limit")
  assert.equal(s[10]!.detail, "in 1200 · out 340 · $ 0.0421 · turns 3")
  assert.equal(s[10]!.ms, 12300)
})

test("missing fields read 'not reported'; other drivers report less", () => {
  let t = traceReduce(emptyTrace(), { kind: "route", driver: "agy", route: null, lane: null, model: null, effort: null, agent: null, permission: null, data_class: null, context: null })
  t = traceReduce(t, { kind: "usage", input_tokens: null, output_tokens: null, cost_usd: null, turns: null, ms: null })
  const s = steps(t)
  assert.equal(s[0]!.detail, "driver: agy · route: not reported · lane: not reported · agent: not reported · permission: not reported · data: not reported · context: not reported")
  assert.equal(s[1]!.detail, "model: not reported · effort: not reported")
  assert.equal(s[2]!.detail, "in not reported · out not reported · $ not reported · turns not reported")
  assert.equal(s[2]!.ms, undefined)
  assert.deepEqual(steps(emptyTrace()), [])
})

test("steps in Arabic", () => {
  const s = steps(traceReduce(emptyTrace(), { kind: "route", driver: "agy" }), true)
  assert.match(s[0]!.detail, /غير متاح/)
  assert.equal(s[0]!.label, "المسار")
})

test("an error ends the steps", () => {
  const s = steps(traceReduce(record(), { kind: "error", message: "timeout" }))
  assert.deepEqual(s.at(-1), { label: "Error", detail: "timeout", kind: "error" })
})

test("shortModel", () => {
  assert.equal(shortModel("claude-opus-5-5"), "opus")
  assert.equal(shortModel("claude-sonnet-5-5"), "sonnet")
  assert.equal(shortModel("gpt-5"), "gpt-5")
  assert.equal(shortModel(null), null)
})

test("the front layer's note is kept on the trace and shown as one step with its source, decision and wait", () => {
  const note = { source: "haiku", kind: "delegate" as const, applied: "dept sales · route plan", reason: null, ms: 640, briefMs: 700 }
  const t = traceFront(traceGate(emptyTrace(), { raw: "x", corrected: "x", usedDept: "sales" }), note)
  assert.equal(t.front?.source, "haiku")
  const step = steps(t).find((s) => s.label === "Front layer")!
  assert.equal(step.ms, 640)
  assert.match(step.detail, /Haiku/)
  assert.match(step.detail, /decided: handed it to a department/)
  // The brief is said once, with its wait, inside what was used.
  assert.match(step.detail, /used: department sales, route plan/)
  assert.match(summaryLine(t, false), /sales · Haiku/)
  assert.ok(steps(t, true).some((s) => s.label === "الطبقة الأمامية"))
})

test("a front layer that was not used says why, and a trace without one reads as before", () => {
  const t = traceFront(emptyTrace(), { source: "haiku", kind: null, applied: null, reason: "timeout", ms: 12000, briefMs: null })
  const step = steps(t).find((s) => s.label === "Front layer")!
  assert.match(step.detail, /not used: it took too long/)
  assert.doesNotMatch(summaryLine(t, false), /Haiku/)
  assert.deepEqual(traceFront(emptyTrace(), null), emptyTrace())
  assert.deepEqual(steps(emptyTrace()), [])
})

test("a brief is named once, with its wait", () => {
  const note = { source: "haiku", kind: "delegate" as const, applied: "dept video · brief", reason: null, ms: 640, briefMs: 520 }
  const detail = steps(traceFront(emptyTrace(), note)).find((x) => x.label === "Front layer")!.detail
  assert.equal(detail.match(/brief/g)?.length, 1)
  assert.match(detail, /brief 520ms/)
  const ar = steps(traceFront(emptyTrace(), note), true).find((x) => x.label === "الطبقة الأمامية")!.detail
  assert.equal(ar.match(/الصياغة/g)?.length, 1)
  assert.match(ar, /٥٢٠/)
})

test("the Arabic front line has no English words except identifiers, and those are isolated", () => {
  const note = { source: "haiku", kind: "delegate" as const, applied: "dept video · route plan · brief", reason: "private, brief: offline", ms: 640, briefMs: 520 }
  const detail = steps(traceFront(emptyTrace(), note), true).find((x) => x.label === "الطبقة الأمامية")!.detail
  const bare = detail.replace(/\u2068[^\u2069]*\u2069/g, "")
  assert.doesNotMatch(bare, /[A-Za-z]/, `Latin outside an isolate: ${bare}`)
  assert.match(detail, /\u2068video\u2069/)
  assert.match(detail, /\u2068plan\u2069/)
  assert.match(detail, /\u2068Haiku\u2069/)
  assert.doesNotMatch(detail, /delegate|private|offline/)
  // The English line says the same in plain words.
  const en = steps(traceFront(emptyTrace(), note)).find((x) => x.label === "Front layer")!.detail
  assert.match(en, /not used: this department's chats are private, brief: no connection/)
  assert.doesNotMatch(en, /offline/)
})

test("the local source is named for the person", () => {
  const note = { source: "local", kind: "answer" as const, applied: "answer", reason: null, ms: 9000, briefMs: null }
  assert.match(steps(traceFront(emptyTrace(), note)).find((x) => x.label === "Front layer")!.detail, /^This computer · decided: answered it · used: the answer$/)
  assert.match(summaryLine(traceFront(emptyTrace(), note), false), /This computer/)
  assert.match(summaryLine(traceFront(emptyTrace(), note), true), /هذا الجهاز/)
})

test("a stopped send does not credit the front layer", () => {
  const note = { source: "haiku", kind: "delegate" as const, applied: "dept video · brief", reason: null, ms: 640, briefMs: 520 }
  const t = traceFront(emptyTrace(), note, true)
  assert.equal(t.front?.applied, null)
  assert.equal(t.front?.reason, "stopped")
  assert.doesNotMatch(summaryLine(t, false), /Haiku/)
  const detail = steps(t).find((x) => x.label === "Front layer")!.detail
  assert.doesNotMatch(detail, /(?<!not )used:/)
  assert.match(detail, /not used: the send was stopped/)
  // A send that was not stopped keeps its note whole.
  assert.equal(traceFront(emptyTrace(), note, false).front?.applied, "dept video · brief")
})

test("a run that ended badly keeps its reason, and an earlier error is the better one", () => {
  const ended = traceReduce(emptyTrace(), { kind: "done", session: null, ok: false, result: "usage limit reached" })
  assert.equal(ended.ok, false)
  assert.equal(ended.error, "usage limit reached")
  const first = traceReduce(traceReduce(emptyTrace(), { kind: "error", message: "no login" }), { kind: "done", session: null, ok: false, result: "exit 1" })
  assert.equal(first.error, "no login")
  for (const result of [null, "", "  "]) assert.match(traceReduce(emptyTrace(), { kind: "done", session: null, ok: false, result }).error ?? "", /without giving a reason/)
  assert.equal(traceReduce(emptyTrace(), { kind: "done", session: "s", ok: true, result: "fine" }).error, emptyTrace().error)
})

test("how full the chat's memory is comes with the usage, and only when the agent says", () => {
  assert.equal(traceReduce(emptyTrace(), { kind: "usage", context_pct: 42 }).usage?.context, 42)
  assert.equal(traceReduce(emptyTrace(), { kind: "usage", context_pct: null }).usage?.context, undefined)
})
