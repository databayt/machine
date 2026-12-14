// node --test src/components/gate/actions.test.ts
// The page's side of `prepare`: one call to Rust, and one more for each reader Rust needs asked (the front layer, the refine). Rust's
// own steps are held by gate/prepare_test.rs; this checks what the page hands over and how it answers what Rust asks.
import assert from "node:assert/strict"
import { test } from "node:test"

import type { FrontAsk, FrontReply, FrontSource } from "../front/types.ts"
import { runPrepare, type PrepareInput, type PrepareStep, type PrepareWire, type Prepared } from "./prepare.ts"

const done = (): PrepareStep => ({ kind: "done", prepared: { prompt: "p", id: "send-1" } as unknown as Prepared })
const base = (over: Partial<PrepareInput> = {}): PrepareInput => ({ raw: "fix the promt page", source: "typed", selectedDept: "tech", repo: null, lang: "en", mode: "full", ...over })

/** A fake of Rust's `prepare`: answers the steps in order and keeps every wire it was handed (as it was at that call). */
function rust(...steps: PrepareStep[]): { call: (w: PrepareWire) => Promise<PrepareStep>; wires: PrepareWire[] } {
  const wires: PrepareWire[] = []
  return { wires, call: async (w) => (wires.push(structuredClone(w)), steps[wires.length - 1] ?? done()) }
}

const decide = (kind: "delegate" | "unsure" | "answer"): FrontReply => ({ ok: true, op: "decide", decision: { kind, dept: null, route: null, reply: "" }, ms: 5 })
const brief: FrontReply = { ok: true, op: "brief", brief: { task: "t", details: [], missing: [] }, ms: 7 }
function source(over: Partial<FrontSource> = {}, answers: { decide?: FrontReply; brief?: FrontReply } = {}): FrontSource & { asks: FrontAsk[] } {
  const asks: FrontAsk[] = []
  return { name: "fake", asks, async call(a) { asks.push(a); return (a.op === "brief" ? answers.brief : answers.decide) ?? { ok: false, reason: "off", ms: 0 } }, ...over }
}
const ASK: PrepareStep = { kind: "front", ask: { text: "fix the promt page and then tell support", dept: null, scores: {}, wantBrief: true } }

test("nobody to ask: one call, the whole input as data, the send's id on it", async () => {
  const r = rust(done())
  const out = await runPrepare(base({ rejected: new Set(["a→b"]), hidden: ["build"], picks: [{ slot: "where", value: "x" }], route: "plan" }), r.call, "send-1")
  assert.equal(out.id, "send-1")
  assert.equal(r.wires.length, 1)
  assert.deepEqual(r.wires[0], {
    raw: "fix the promt page", source: "typed", selectedDept: "tech", repo: null, rejected: ["a→b"], lang: "en", hidden: ["build"], picks: [{ slot: "where", value: "x" }],
    mode: "full", route: "plan", id: "send-1", front: null, private: false, refine: false, preview: false, replies: {},
  })
})

test("the front layer is named, not handed over: its name and how it must be asked", async () => {
  const r = rust(done())
  await runPrepare(base({ front: source({ serial: true, noBrief: true }), private: true, refine: async () => "x" }), r.call, "i")
  assert.deepEqual([r.wires[0]!.front, r.wires[0]!.private, r.wires[0]!.refine], [{ name: "fake", serial: true, noBrief: true, noIntent: false }, true, true])
})

test("Rust asks the front layer: the page asks decide and brief together, and calls again with both answers", async () => {
  const r = rust(ASK, done())
  const src = source({}, { decide: decide("delegate"), brief })
  const out = await runPrepare(base({ front: src }), r.call, "i")
  assert.equal(out.prompt, "p")
  assert.deepEqual(src.asks.map((a) => a.op).sort(), ["brief", "decide"])
  assert.equal(src.asks[0]!.several, true, "a message of several jobs is flagged for the reader")
  assert.deepEqual(r.wires[1]!.replies.front, { decide: decide("delegate"), brief })
  assert.deepEqual(r.wires[1]!.id, "i", "every call of one send names the same id")
})

test("a serial reader is asked one thing at a time, and the brief only when the message runs on", async () => {
  for (const [kind, ops] of [["unsure", ["decide", "brief"]], ["delegate", ["decide", "brief"]], ["answer", ["decide"]]] as const) {
    const src = source({ serial: true }, { decide: decide(kind), brief })
    const r = rust(ASK, done())
    await runPrepare(base({ front: src }), r.call, "i")
    assert.deepEqual(src.asks.map((a) => a.op), ops, kind)
    assert.equal(r.wires[1]!.replies.front?.brief === null, kind === "answer")
  }
})

test("Rust wants the intent lane: it is asked in the same step and handed back with the rest", async () => {
  const src = source({}, { decide: decide("unsure"), brief })
  const call = src.call
  const lane: FrontReply = { ok: true, op: "intent", intent: "fix", ms: 2 }
  src.call = async (a) => (a.op === "intent" ? (src.asks.push(a), lane) : call(a))
  const r = rust({ kind: "front", ask: { text: "broken", dept: null, scores: {}, wantBrief: true, wantIntent: true } }, done())
  await runPrepare(base({ front: src }), r.call, "i")
  assert.equal(r.wires.length, 2)
  assert.deepEqual(r.wires[1]!.replies.front, { decide: decide("unsure"), brief, intent: lane })
})

test("a reader that writes no brief is never asked for one, and a reader that throws answers a failure", async () => {
  const quiet = source({ noBrief: true }, { decide: decide("delegate"), brief })
  await runPrepare(base({ front: quiet }), rust(ASK, done()).call, "i")
  assert.deepEqual(quiet.asks.map((a) => a.op), ["decide"])
  const r = rust(ASK, done())
  await runPrepare(base({ front: source({ call: async () => { throw new Error("boom") } }) }), r.call, "i")
  assert.deepEqual(r.wires[1]!.replies.front, { decide: { ok: false, reason: "error", ms: 0 }, brief: { ok: false, reason: "error", ms: 0 } })
})

test("Rust asks the refine: the page runs it once, times it, and a failure is a null text", async () => {
  const ask: PrepareStep = { kind: "refine", text: "fix", dept: "tech" }
  const seen: [string, string][] = []
  const r = rust(ask, done())
  await runPrepare(base({ refine: async (t, d) => (seen.push([t, d]), "## Task\nx") }), r.call, "i")
  assert.deepEqual(seen, [["fix", "tech"]])
  assert.equal(r.wires[1]!.replies.refine?.text, "## Task\nx")
  assert.ok(Number.isInteger(r.wires[1]!.replies.refine?.ms))
  const bad = rust(ask, done())
  await runPrepare(base({ refine: async () => { throw new Error("no") } }), bad.call, "i")
  assert.equal(bad.wires[1]!.replies.refine?.text, null)
})

test("a front layer, then a refine, then done: three calls, the answers kept", async () => {
  const r = rust(ASK, { kind: "refine", text: "fix", dept: "tech" }, done())
  await runPrepare(base({ front: source({}, { decide: decide("unsure") }), refine: async () => "r" }), r.call, "i")
  assert.equal(r.wires.length, 3)
  assert.deepEqual([Object.keys(r.wires[2]!.replies).sort(), r.wires[2]!.replies.refine?.text], [["front", "refine"], "r"])
})

test("a preview and a record carry no reader, no refine and no front layer", async () => {
  for (const over of [{ preview: true }, { mode: "record" as const }]) {
    const r = rust(done())
    await runPrepare(base({ ...over, front: source(), refine: async () => "x" }), r.call, "i")
    assert.equal(r.wires[0]!.front, null)
  }
  const r = rust(done())
  await runPrepare(base({ preview: true, refine: async () => "x" }), r.call, "i")
  assert.equal(r.wires[0]!.refine, false)
  assert.equal(r.wires[0]!.preview, true)
})

test("the app not answering rejects, and so does a send Rust never finishes or asks of a reader nobody named", async () => {
  await assert.rejects(runPrepare(base(), async () => { throw new Error("not in the app") }, "i"))
  await assert.rejects(runPrepare(base({ front: source() }), async () => ASK, "i"), /did not finish/)
  await assert.rejects(runPrepare(base(), rust(ASK).call, "i"), /did not name/)
})
