// node --test src/components/front/choice.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { EMPTY_VOCAB } from "../gate/pure.ts"
import type { Gate, GatePack } from "../gate/types.ts"
import { runGate } from "../intent/recorded.ts"
import { FALLBACK, HEDGE_MS, NOT_CONNECTED, SKIP_MS, both, chooseSource, haikuFirst, localOnly, localState, makeSkip, unavailable } from "./choice.ts"
import { askFront, type FrontAskSpec } from "./ask.ts"
import { severalJobs } from "./several.ts"
import type { FrontAsk, FrontBrief, FrontDecision, FrontReply, FrontSource } from "./types.ts"

const PACKS: GatePack[] = JSON.parse(readFileSync(new URL("../gate/packs.fixture.json", import.meta.url), "utf8"))
const gateFor = (raw: string): Gate => runGate({ raw, source: "typed", selectedDept: "tech", packs: PACKS, vocab: EMPTY_VOCAB, catalog: [], hidden: [], repo: null })

const decide = (d: Partial<FrontDecision>, ms = 640): FrontReply => ({ ok: true, op: "decide", decision: { kind: "unsure", dept: null, route: null, reply: "", ...d }, ms })
const brief = (ms = 700, b: Partial<FrontBrief> = {}): FrontReply => ({ ok: true, op: "brief", brief: { task: "Show the grades", details: ["parents asked"], missing: [], ...b }, ms })
const failed = (reason: string, ms = 0): FrontReply => ({ ok: false, reason, ms })
const sales = (): FrontReply => decide({ kind: "delegate", dept: "sales", route: "plan" })

/** A source that records every ask and answers by op; `busy` counts the calls in flight at once. */
function fake(name: string, answers: { decide?: FrontReply | (() => never); brief?: FrontReply | (() => never) }, delayMs = 0): FrontSource & { asks: FrontAsk[]; maxBusy: number } {
  const src = {
    name,
    asks: [] as FrontAsk[],
    maxBusy: 0,
    busy: 0,
    async call(ask: FrontAsk): Promise<FrontReply> {
      src.asks.push(ask)
      src.busy++
      src.maxBusy = Math.max(src.maxBusy, src.busy)
      if (delayMs) await new Promise((r) => setTimeout(r, delayMs))
      src.busy--
      const a = ask.op === "brief" ? answers.brief : answers.decide
      if (typeof a === "function") return a()
      return a ?? failed("bad_reply")
    },
  }
  return src
}

const READY = { usable: true, warm: false } as const
const WARM = { usable: true, warm: true } as const
const ASK = (op: "decide" | "brief", several = false): FrontAsk => ({ op, text: "a mother cannot see the homework", dept: null, several })

// --- the setting picks the reader ----------------------------------------------------------------------------------

test("haiku and off: as before; the old values keep working and an absent one reads as haiku", () => {
  const h = fake("haiku", {}), l = fake("local", {})
  const unusable = { usable: false, why: "not_installed" } as const
  assert.equal(chooseSource("haiku", h, l, unusable), h, "no usable 2B: plain Haiku")
  assert.equal(chooseSource(undefined, h, l, unusable), h)
  assert.equal(chooseSource(null, h, l, unusable), h)
  assert.equal(chooseSource("haiku", h, l, READY)?.name, "haiku", "a usable 2B stands behind Haiku")
  assert.notEqual(chooseSource("haiku", h, l, READY), h)
  assert.equal(chooseSource("haiku", h, l, READY)?.serial ?? false, false, "decide and brief stay parallel")
  assert.equal(chooseSource("off", h, l, READY), null)
  assert.equal(chooseSource("off", h, l, { usable: false, why: "x" }), null)
})

test("this computer: the 2B alone; right, unsure, failing, slow and not installed never reach Haiku", async () => {
  const cases: [string, FrontReply][] = [
    ["right", sales()],
    ["unsure", decide({ kind: "unsure" })],
    ["timeout", failed("timeout", 20000)],
    ["failing", failed("bad_reply")],
    ["cut off", failed("cut_off")],
  ]
  for (const [name, answer] of cases) {
    const h = fake("haiku", { decide: sales(), brief: brief() }), l = fake("local", { decide: answer })
    const src = chooseSource("local", h, l, READY)!
    const r = await src.call(ASK("decide"))
    assert.equal(h.asks.length, 0, `${name}: Haiku was never asked`)
    assert.equal(l.asks.length, 1)
    assert.equal(r.source, "local", name)
    assert.equal(r.ok, answer.ok, name)
  }
  for (const why of ["not_installed", "too_slow"]) {
    const h = fake("haiku", { decide: sales(), brief: brief() }), l = fake("local", { decide: sales() })
    const src = chooseSource("local", h, l, { usable: false, why })!
    const r = await src.call(ASK("decide"))
    assert.deepEqual([r.ok, r.ok ? null : r.reason], [false, why], "it says so, plainly")
    assert.equal(h.asks.length + l.asks.length, 0, `${why}: nothing was asked of anyone`)
  }
})

test("this computer: a message of several jobs is not shown to the 2B or to Haiku", async () => {
  const h = fake("haiku", { decide: sales(), brief: brief() }), l = fake("local", { decide: sales() })
  const r = await localOnly(l).call(ASK("decide", true))
  assert.deepEqual([r.ok, r.ok ? null : r.reason], [false, "several"])
  assert.equal(l.asks.length + h.asks.length, 0)
})

test("this computer writes no brief: it is refused before anyone is asked, and the source says so", async () => {
  const h = fake("haiku", { decide: sales(), brief: brief() }), l = fake("local", { decide: sales(), brief: brief() })
  const src = localOnly(l)
  assert.equal(src.noBrief, true)
  const r = await src.call(ASK("brief"))
  assert.deepEqual([r.ok, r.ok ? null : r.reason], [false, "no_brief"])
  assert.equal(l.asks.length + h.asks.length, 0)
})

test("both: the 2B answers when it is sure, and Haiku is not asked", async () => {
  const h = fake("haiku", { decide: decide({ kind: "delegate", dept: "tech", route: "do" }), brief: brief(100) }), l = fake("local", { decide: sales(), brief: brief(9000) })
  const src = both(h, l)
  const d = await src.call(ASK("decide"))
  assert.equal(d.source, "local")
  assert.equal(d.ok && d.op === "decide" && d.decision.dept, "sales")
  assert.equal(h.asks.length, 0)
  assert.notEqual(src.noBrief, true, "under both a brief is Haiku's")
  const b = await src.call(ASK("brief"))
  assert.equal(b.source, "haiku", "the brief is always Haiku's")
  assert.deepEqual(l.asks.map((a) => a.op), ["decide"], "the 2B never writes one")
})

test("both: Haiku is asked when the 2B is unsure, fails, times out or is cut off, and its brief follows", async () => {
  for (const answer of [decide({ kind: "unsure" }, 11000), failed("timeout", 20000), failed("bad_reply", 300), failed("port_busy"), failed("not_installed")]) {
    const h = fake("haiku", { decide: sales(), brief: brief(100) }), l = fake("local", { decide: answer, brief: brief(9000) })
    const src = both(h, l)
    const d = await src.call(ASK("decide"))
    assert.equal(d.source, "haiku")
    assert.equal(d.ok && d.op === "decide" && d.decision.dept, "sales")
    assert.equal(d.ms, 640 + answer.ms, "the wait is both waits")
    const b = await src.call(ASK("brief"))
    assert.equal(b.source, "haiku")
    assert.deepEqual(l.asks.map((a) => a.op), ["decide"], "the 2B writes no brief")
  }
})

test("both: a message of several jobs goes straight to Haiku, and the 2B is not asked", async () => {
  const h = fake("haiku", { decide: decide({ kind: "split" }) }), l = fake("local", { decide: sales() })
  const r = await both(h, l).call(ASK("decide", true))
  assert.equal(r.source, "haiku")
  assert.equal(l.asks.length, 0)
  assert.equal(h.asks.length, 1)
})

test("both when the 2B cannot be used here behaves as Haiku", () => {
  const h = fake("haiku", {}), l = fake("local", {})
  for (const why of ["not_installed", "too_slow"]) assert.equal(chooseSource("both", h, l, { usable: false, why }), h)
})

test("the app's status becomes a state: only ready is usable", () => {
  assert.deepEqual(localState({ state: "ready" }), { usable: true, warm: false })
  assert.deepEqual(localState({ state: "ready", serving: true }), { usable: true, warm: true })
  assert.deepEqual(localState({ state: "ready", serving: false }), { usable: true, warm: false })
  assert.deepEqual(localState({ state: "paused", serving: true }), { usable: false, why: "not_installed" })
  assert.deepEqual(localState({ state: "slow" }), { usable: false, why: "too_slow" })
  for (const s of ["none", "downloading", "paused", "preparing", "failed", "unsupported"] as const) assert.deepEqual(localState({ state: s }), { usable: false, why: "not_installed" })
  assert.deepEqual(localState(null), { usable: false, why: "not_installed" })
})

// --- Haiku first, the 2B when Haiku is not connected -------------------------------------------------------------

const clock = () => {
  const c = { t: 1000, now: () => c.t }
  return c
}

test("haiku first: every not-connected reason falls back to the 2B, tagged local, with both waits", async () => {
  assert.deepEqual([...NOT_CONNECTED].sort(), ["billing", "capped", "daily", "ledger", "model_error", "no_token", "off", "offline", "status"])
  for (const reason of NOT_CONNECTED) {
    const h = fake("haiku", { decide: failed(reason, 300) }), l = fake("local", { decide: sales() })
    const r = await haikuFirst(h, l, makeSkip(clock().now)).call(ASK("decide"))
    assert.equal(r.source, "local", reason)
    assert.equal(r.ok && r.op === "decide" && r.decision.dept, "sales", reason)
    assert.equal(r.ms, 300 + 640, `${reason}: both waits`)
  }
})

test("haiku first: the wider reasons fall to the 2B, and none but not-connected ones trips the skip", async () => {
  assert.deepEqual([...FALLBACK].filter((r) => !NOT_CONNECTED.has(r)).sort(), ["bad_reply", "cut_off", "error", "timeout", "unreachable"])
  for (const reason of ["timeout", "bad_reply", "error", "cut_off", "unreachable"]) {
    const h = fake("haiku", { decide: failed(reason, 400) }), l = fake("local", { decide: sales() })
    const skip = makeSkip(clock().now)
    const r = await haikuFirst(h, l, skip).call(ASK("decide"))
    assert.deepEqual([r.ok, r.source, r.ms], [true, "local", 400 + 640], reason)
    assert.equal(skip.active(), null, `${reason}: Haiku is not skipped`)
    const many = await haikuFirst(h, l, skip).call(ASK("decide", true))
    assert.equal(many.ok, false, `${reason}: several jobs never reach the 2B`)
  }
})

test("haiku first: a secret or a too-long message is never sent to the 2B", async () => {
  for (const reason of ["secret", "too_long"]) {
    const h = fake("haiku", { decide: failed(reason, 50) }), l = fake("local", { decide: sales() })
    const r = await haikuFirst(h, l, makeSkip(clock().now)).call(ASK("decide"))
    assert.deepEqual([r.ok, r.ok ? null : r.reason, r.source], [false, reason, "haiku"])
    assert.equal(l.asks.length, 0, reason)
  }
})

test("haiku first: any other failure stays a failure and the 2B is never asked", async () => {
  for (const reason of ["too_long", "secret", "setting", "bad_json", "bad_request"]) {
    const h = fake("haiku", { decide: failed(reason, 50) }), l = fake("local", { decide: sales() })
    const skip = makeSkip(clock().now)
    const r = await haikuFirst(h, l, skip).call(ASK("decide"))
    assert.deepEqual([r.ok, r.ok ? null : r.reason, r.source], [false, reason, "haiku"], reason)
    assert.equal(l.asks.length, 0, reason)
    assert.equal(skip.active(), null, `${reason}: Haiku is not skipped`)
  }
})

test("haiku first: a working Haiku is untouched, and the 2B is not asked", async () => {
  const h = fake("haiku", { decide: sales() }), l = fake("local", { decide: decide({ kind: "unsure" }) })
  const r = await haikuFirst(h, l, makeSkip(clock().now)).call(ASK("decide"))
  assert.equal(r.source, "haiku")
  assert.equal(l.asks.length, 0)
})

test("haiku first: several jobs and briefs never reach the 2B, and keep Haiku's reason", async () => {
  const h = fake("haiku", { decide: failed("offline", 10), brief: failed("capped", 10) }), l = fake("local", { decide: sales(), brief: brief() })
  const src = haikuFirst(h, l, makeSkip(clock().now))
  const many = await src.call(ASK("decide", true))
  assert.deepEqual([many.ok, many.ok ? null : many.reason, many.source], [false, "offline", "haiku"])
  const b = await src.call(ASK("brief"))
  assert.deepEqual([b.ok, b.ok ? null : b.reason], [false, "offline"], "brief fails at once with the remembered reason")
  assert.equal(l.asks.length, 0)
})

test("haiku first: a 2B that fails too gives Haiku's own reason, tagged haiku", async () => {
  for (const second of [failed("timeout", 20000), failed("not_installed"), failed("bad_reply")]) {
    const h = fake("haiku", { decide: failed("no_token", 100) }), l = fake("local", { decide: second })
    const r = await haikuFirst(h, l, makeSkip(clock().now)).call(ASK("decide"))
    assert.deepEqual([r.ok, r.ok ? null : r.reason, r.source], [false, "no_token", "haiku"])
    assert.equal(r.ms, 100 + second.ms)
  }
})

test("haiku first: after a not-connected failure Haiku is skipped for 60 s, then asked again", async () => {
  const c = clock()
  const h = fake("haiku", { decide: failed("offline", 5), brief: failed("offline", 5) }), l = fake("local", { decide: sales() })
  const src = haikuFirst(h, l, makeSkip(c.now))
  await src.call(ASK("decide"))
  assert.equal(h.asks.length, 1)
  c.t += SKIP_MS - 1
  const during = await src.call(ASK("decide"))
  assert.equal(h.asks.length, 1, "Haiku was not asked inside the window")
  assert.equal(during.source, "local")
  const brief1 = await src.call(ASK("brief"))
  assert.deepEqual([brief1.ok, brief1.ok ? null : brief1.reason], [false, "offline"])
  assert.equal(h.asks.length, 1)
  c.t += 1
  await src.call(ASK("decide"))
  assert.equal(h.asks.length, 2, "asked again once the window closed")
})

test("haiku first: decide and brief run together, one failing never breaks the other's handling", async () => {
  const h = fake("haiku", { decide: sales(), brief: failed("status", 5) }), l = fake("local", { decide: sales() })
  const skip = makeSkip(clock().now)
  const src = haikuFirst(h, l, skip)
  const [d, b] = await Promise.all([src.call(ASK("decide")), src.call(ASK("brief"))])
  assert.deepEqual([d.ok, d.source], [true, "haiku"], "the decision Haiku already gave stands")
  assert.deepEqual([b.ok, b.ok ? null : b.reason], [false, "status"])
  assert.equal(skip.active(), "status")
  // a second failure inside the window neither extends it nor changes the reason
  skip.trip("offline")
  assert.equal(skip.active(), "status")
})

test("this computer never calls Haiku, whatever the 2B says", async () => {
  const h = fake("haiku", { decide: sales() }), l = fake("local", { decide: failed("offline") })
  const r = await chooseSource("local", h, l, READY)!.call(ASK("decide"))
  assert.equal(r.source, "local")
  assert.equal(h.asks.length, 0)
})

// What the page asks of the chosen source (front/ask.ts); what Rust makes of the answers is front/stage_test.rs.
const OPEN = "can you help me with something about the quarter"
const LOOSE_MANY = "fix the login bug and then tell support what to answer the schools"
const spec = (text = OPEN, wantBrief = true): FrontAskSpec => ({ text, dept: null, scores: {}, wantBrief })

test("ask: Haiku not connected, the 2B decides; the answer names the 2B and Haiku's brief failure is kept", async () => {
  const h = fake("haiku", { decide: failed("no_token", 40), brief: failed("no_token", 40) }), l = fake("local", { decide: sales() })
  const r = await askFront(chooseSource("haiku", h, l, READY, makeSkip(clock().now))!, spec())
  assert.equal(r.decide.source, "local")
  assert.equal(r.decide.ok && r.decide.op === "decide" && r.decide.decision.kind, "delegate")
  assert.deepEqual(r.brief, { ...failed("no_token", 40), source: "haiku" })
})

test("ask: this computer decides and nothing more: no brief is asked, Haiku never asked", async () => {
  const h = fake("haiku", { decide: sales(), brief: brief() }), l = fake("local", { decide: sales(), brief: brief(900) }, 20)
  const r = await askFront(chooseSource("local", h, l, READY)!, spec())
  assert.deepEqual(l.asks.map((a) => a.op), ["decide"], "only the decision")
  assert.equal(h.asks.length, 0)
  assert.equal(r.brief, null, "no brief: the refine runs as it does today")
})

test("ask: both decides on the 2B, then Haiku writes the brief, one call at a time", async () => {
  const h = fake("haiku", { decide: sales(), brief: brief(300) }, 10), l = fake("local", { decide: sales() }, 10)
  const r = await askFront(chooseSource("both", h, l, READY)!, spec())
  assert.deepEqual(l.asks.map((a) => a.op), ["decide"])
  assert.deepEqual(h.asks.map((a) => a.op), ["brief"], "Haiku was asked for the brief only")
  assert.equal(l.maxBusy + h.maxBusy, 2)
  assert.equal(r.decide.source, "local", "the trace names who decided")
  assert.equal(r.brief?.ok && r.brief.op === "brief" && r.brief.brief.task, "Show the grades")
})

test("ask: a greeting the 2B answers makes no Haiku call under both, and none under this computer", async () => {
  for (const mode of ["local", "both"] as const) {
    const h = fake("haiku", { decide: sales(), brief: brief() }), l = fake("local", { decide: decide({ kind: "answer", reply: "Hello! How can I help?" }) })
    const r = await askFront(chooseSource(mode, h, l, READY)!, spec("hi"))
    assert.equal(r.decide.ok && r.decide.op === "decide" && r.decide.decision.kind, "answer", mode)
    assert.deepEqual(l.asks.map((a) => a.op), ["decide"])
    assert.equal(h.asks.length, 0, `${mode}: Haiku was never called`)
    assert.equal(r.brief, null)
  }
})

test("ask: under both, an unsure 2B still gets Haiku's brief once the message runs on", async () => {
  const h = fake("haiku", { decide: sales(), brief: brief(300) }), l = fake("local", { decide: decide({ kind: "unsure" }) })
  const r = await askFront(chooseSource("both", h, l, READY)!, spec())
  assert.ok(r.brief?.ok)
  assert.deepEqual(h.asks.map((a) => a.op), ["decide", "brief"])
  assert.equal(r.decide.source, "haiku", "the 2B was unsure: Haiku's decision stands, and the answer names it")
  assert.deepEqual(l.asks.map((a) => a.op), ["decide"])
})

test("ask: this computer never reaches Haiku, the split included: several jobs are refused before anyone is asked", async () => {
  const h = fake("haiku", { decide: decide({ kind: "split" }), brief: brief() }), l = fake("local", { decide: decide({ kind: "split" }), brief: brief() })
  assert.equal(severalJobs(LOOSE_MANY), true)
  const r = await askFront(chooseSource("local", h, l, READY)!, spec(LOOSE_MANY))
  assert.equal(h.asks.length + l.asks.length, 0)
  assert.deepEqual([r.decide.ok, !r.decide.ok && r.decide.reason, r.decide.source], [false, "several", "local"])
})

test("ask: both sends a message of several jobs to Haiku, which decides the split", async () => {
  const h = fake("haiku", { decide: decide({ kind: "split" }) }), l = fake("local", { decide: sales() })
  const r = await askFront(chooseSource("both", h, l, READY)!, spec(LOOSE_MANY, false))
  assert.equal(r.decide.ok && r.decide.op === "decide" && r.decide.decision.kind, "split")
  assert.equal(l.asks.length, 0)
  assert.equal(r.decide.source, "haiku")
})

test("ask: this computer that is too slow answers with the reason, and Haiku is untouched", async () => {
  const h = fake("haiku", { decide: sales(), brief: brief() })
  const r = await askFront(chooseSource("local", h, fake("local", {}), { usable: false, why: "too_slow" })!, spec())
  assert.deepEqual([r.decide.ok, !r.decide.ok && r.decide.reason], [false, "too_slow"])
  assert.equal(h.asks.length, 0)
})

test("ask: Haiku alone still asks decision and brief together", async () => {
  const h = fake("haiku", { decide: sales(), brief: brief() }, 15)
  await askFront(h, spec())
  assert.equal(h.maxBusy, 2)
})

test("several jobs, in English and Arabic", () => {
  const yes = [
    "have marketing draft the launch post and sales prepare the price sheet",
    "fix the login bug and then tell support what to answer the schools",
    "record a demo of the admission flow and write a post to go with it",
    "research three competitors, then decide our price for next year",
    "خلي التسويق يكتب المنشور والمبيعات تجهز عرض السعر",
    "اكتب منشور عن المدرسة ثم صمم صورة له",
  ]
  const no = ["a mother cannot see her son's homework", "how many months of runway do we have left", "hi", "الأهل يقولون الدرجات لا تظهر", "اكتب نص إعلان لموسم التسجيل", ""]
  for (const t of yes) assert.equal(severalJobs(t, gateFor(t).scores), true, t)
  for (const t of no) assert.equal(severalJobs(t, gateFor(t).scores), false, t)
  assert.equal(severalJobs("launch the new page", { tech: 3, marketing: 2 }), true, "the gate's own scores count")
})

// --- the hedge: a warm 2B is asked too when Haiku is slow ------------------------------------------------------------

/** A source whose answer the test releases by hand. */
function manual(name: string): FrontSource & { asks: FrontAsk[]; answer(r: FrontReply): void } {
  let release: (r: FrontReply) => void = () => {}
  const src = {
    name,
    asks: [] as FrontAsk[],
    call(ask: FrontAsk): Promise<FrontReply> {
      src.asks.push(ask)
      return new Promise((res) => (release = res))
    },
    answer: (r: FrontReply) => release(r),
  }
  return src
}

/** A timer the test fires by hand, and a clock it moves. */
function hand() {
  const t = { fns: [] as { fn: () => void; ms: number; live: boolean }[], t: 0 }
  return {
    timer: (fn: () => void, ms: number) => {
      const e = { fn, ms, live: true }
      t.fns.push(e)
      return () => void (e.live = false)
    },
    now: () => t.t,
    fire() {
      for (const e of t.fns) if (e.live) { e.live = false; e.fn() }
    },
    advance(ms: number) { t.t += ms },
    get pending() { return t.fns.filter((e) => e.live).length },
    get ms() { return t.fns[0]?.ms },
  }
}
const tick = () => new Promise((r) => setImmediate(r))
const hedged = (h: FrontSource, l: FrontSource, x = hand()) => ({ x, src: haikuFirst(h, l, makeSkip(clock().now), { warm: true, timer: x.timer, now: x.now }) })

test("hedge: Haiku answers fast and wins; the timer is cancelled and the 2B never asked", async () => {
  const h = manual("haiku"), l = manual("local")
  const { x, src } = hedged(h, l)
  const p = src.call(ASK("decide"))
  assert.equal(x.ms, HEDGE_MS)
  x.advance(900)
  h.answer(sales())
  const r = await p
  assert.deepEqual([r.ok, r.source, r.ms], [true, "haiku", 900])
  assert.equal(l.asks.length, 0)
  assert.equal(x.pending, 0)
})

test("hedge: Haiku slow, the 2B starts at HEDGE_MS and wins", async () => {
  const h = manual("haiku"), l = manual("local")
  const { x, src } = hedged(h, l)
  const p = src.call(ASK("decide"))
  await tick()
  assert.equal(l.asks.length, 0, "not asked before the timer")
  x.advance(HEDGE_MS)
  x.fire()
  await tick()
  assert.equal(l.asks.length, 1)
  x.advance(600)
  l.answer(sales())
  const r = await p
  assert.deepEqual([r.ok, r.source, r.ms], [true, "local", HEDGE_MS + 600])
})

test("hedge: a 2B that is unsure waits for Haiku, and Haiku's decision wins", async () => {
  const h = manual("haiku"), l = manual("local")
  const { x, src } = hedged(h, l)
  let settled = false
  const p = src.call(ASK("decide")).then((r) => ((settled = true), r))
  x.fire()
  await tick()
  l.answer(decide({ kind: "unsure" }))
  await tick()
  assert.equal(settled, false, "waits for Haiku")
  h.answer(sales())
  const r = await p
  assert.deepEqual([r.ok, r.source], [true, "haiku"])
})

test("hedge: an unsure 2B stands when Haiku then fails with a fallback reason; a plain failure keeps Haiku's reason", async () => {
  const h = manual("haiku"), l = manual("local")
  const a = hedged(h, l)
  const p = a.src.call(ASK("decide"))
  a.x.fire()
  await tick()
  l.answer(decide({ kind: "unsure" }))
  await tick()
  h.answer(failed("timeout", 5000))
  const r = await p
  assert.deepEqual([r.ok, r.source], [true, "local"])
  const h2 = manual("haiku"), l2 = manual("local")
  const b = hedged(h2, l2)
  const q = b.src.call(ASK("decide"))
  b.x.fire()
  await tick()
  h2.answer(failed("secret"))
  const r2 = await q
  assert.deepEqual([r2.ok, r2.ok ? null : r2.reason, r2.source], [false, "secret", "haiku"], "a secret ends it at once")
})

test("hedge: Haiku fails before the timer, the 2B starts at once (no waiting for 3 s)", async () => {
  const h = manual("haiku"), l = manual("local")
  const { x, src } = hedged(h, l)
  const p = src.call(ASK("decide"))
  h.answer(failed("offline"))
  await tick()
  assert.equal(l.asks.length, 1)
  assert.equal(x.pending, 0)
  l.answer(sales())
  const r = await p
  assert.deepEqual([r.ok, r.source], [true, "local"])
})

test("hedge: both fail gives Haiku's reason", async () => {
  const h = manual("haiku"), l = manual("local")
  const { x, src } = hedged(h, l)
  const p = src.call(ASK("decide"))
  x.fire()
  await tick()
  l.answer(failed("start_failed"))
  await tick()
  h.answer(failed("timeout"))
  const r = await p
  assert.deepEqual([r.ok, r.ok ? null : r.reason, r.source], [false, "timeout", "haiku"])
})

test("hedge: none when the 2B is not warm, the message has several jobs, or it is a brief", async () => {
  const mk = (warm: boolean) => {
    const h = fake("haiku", { decide: sales(), brief: brief() }), l = fake("local", { decide: sales() })
    const x = hand()
    return { h, l, x, src: haikuFirst(h, l, makeSkip(clock().now), { warm, timer: x.timer, now: x.now }) }
  }
  const cold = mk(false)
  await cold.src.call(ASK("decide"))
  assert.equal(cold.x.pending, 0, "no timer when cold")
  const warm = mk(true)
  await warm.src.call(ASK("decide", true))
  await warm.src.call(ASK("brief"))
  assert.equal(warm.x.pending, 0, "no timer for several jobs or a brief")
  assert.equal(warm.l.asks.length, 0)
  // chooseSource passes the warm flag through
  const w = mk(true)
  const viaChoose = chooseSource("haiku", w.h, w.l, WARM, makeSkip(clock().now), w.x.timer)!
  await viaChoose.call(ASK("decide"))
  assert.equal(w.x.pending, 0, "Haiku answered, the hedge timer was cancelled")
  assert.equal(w.x.ms, HEDGE_MS, "the hedge timer was set")
})

// --- the intent lane: Haiku's alone, beside the decision --------------------------------------------------------------

const lane: FrontReply = { ok: true, op: "intent", intent: "fix", ms: 3 }
const laneSpec = (text = OPEN): FrontAskSpec => ({ ...spec(text), wantIntent: true })
/** Haiku that answers each op with its own reply. */
function laneHaiku(delayMs = 0, intent: FrontReply = lane): FrontSource & { asks: FrontAsk[]; maxBusy: number } {
  const src = fake("haiku", { decide: sales(), brief: brief() }, delayMs)
  const call = src.call
  src.call = async (a) => {
    const r = await call(a)
    return a.op === "intent" ? intent : r
  }
  return src
}

test("intent: asked beside decision and brief, under haiku alone and behind a usable 2B", async () => {
  for (const state of [{ usable: false, why: "not_installed" } as const, READY]) {
    const h = laneHaiku(15), l = fake("local", { decide: sales() })
    const r = await askFront(chooseSource("haiku", h, l, state, makeSkip(clock().now))!, laneSpec())
    assert.equal(h.maxBusy, 3, "all three in one wait")
    assert.equal(r.intent?.ok && r.intent.op === "intent" && r.intent.intent, "fix")
    assert.equal(l.asks.length, 0)
  }
})

test("intent: under both it is Haiku's, and starts without waiting for the slow 2B", async () => {
  const h = laneHaiku(), l = fake("local", { decide: decide({ kind: "answer", reply: "Hi" }) }, 20)
  const pending = askFront(chooseSource("both", h, l, READY)!, laneSpec())
  await new Promise((r) => setTimeout(r, 5))
  assert.deepEqual(h.asks.map((a) => a.op), ["intent"], "asked while the 2B is still deciding")
  const r = await pending
  assert.ok(r.intent?.ok)
  assert.deepEqual(l.asks.map((a) => a.op), ["decide"])
})

test("intent: this computer alone never asks it, and nothing is asked unless wanted", async () => {
  const h = laneHaiku(), l = fake("local", { decide: sales() })
  for (const state of [READY, { usable: false, why: "too_slow" } as const]) {
    const r = await askFront(chooseSource("local", h, l, state)!, laneSpec())
    assert.equal(r.intent, undefined)
  }
  assert.equal(h.asks.length, 0)
  assert.ok(l.asks.every((a) => a.op === "decide"))
  const r = await askFront(h, spec())
  assert.equal("intent" in r, false)
})

test("intent: a failure never reaches the 2B and never trips Haiku's breaker, which it still respects", async () => {
  const skip = makeSkip(clock().now)
  const h = laneHaiku(0, failed("status")), l = fake("local", { decide: sales() })
  const src = haikuFirst(h, l, skip)
  const r = await src.call({ op: "intent", text: OPEN })
  assert.deepEqual([r.ok, r.source, skip.active()], [false, "haiku", null], "an old server's 400 must not turn Haiku off")
  assert.equal(l.asks.length, 0)
  skip.trip("offline")
  const again = await src.call({ op: "intent", text: OPEN })
  assert.deepEqual([!again.ok && again.reason, h.asks.length], ["offline", 1], "not asked inside the window")
})
