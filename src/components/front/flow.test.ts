// node --test src/components/front/flow.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { EMPTY_VOCAB, packFor } from "../gate/pure.ts"
import type { Gate, GatePack } from "../gate/types.ts"
import { runGate } from "../intent/recorded.ts"
import { SPLIT_MAX, TEXT_MAX, briefText, frontStage, gateLeftOpen, isFresh, routeFor, type FrontStageInput } from "./flow.ts"
import { fail, sane } from "./reply.ts"
import type { FrontAsk, FrontBrief, FrontDecision, FrontReply, FrontSource } from "./types.ts"

/** The eight real packs (the same fixture the gate's tests read). */
const PACKS: GatePack[] = JSON.parse(readFileSync(new URL("../gate/packs.fixture.json", import.meta.url), "utf8"))

const gateFor = (raw: string, packs: GatePack[] = PACKS, selectedDept = "tech"): Gate => runGate({ raw, source: "typed", selectedDept, packs, vocab: EMPTY_VOCAB, catalog: [], hidden: [], repo: null })

// What the gate makes of these (checked below): "hi" places nothing; "fix the login bug in hogwarts" picks tech and no formula;
// "fix the mobile app crash on the signup screen please" picks tech and a formula, so it is placed clearly.
const HI = "hi"
const NO_FORMULA = "fix the login bug in hogwarts"
const PLACED = "fix the mobile app crash on the signup screen please"
const OPEN_ASK = "can you help me with something about the quarter"

const decide = (d: Partial<FrontDecision>, ms = 640): FrontReply => ({ ok: true, op: "decide", decision: { kind: "unsure", dept: null, route: null, reply: "", ...d }, ms })
const brief = (b: Partial<FrontBrief> = {}, ms = 700): FrontReply => ({ ok: true, op: "brief", brief: { task: "Fix the login bug", details: ["it fails on Safari"], missing: ["which school?"], ...b }, ms })

/** A source that records every ask and answers by job. */
function source(answers: { decide?: FrontReply | (() => never); brief?: FrontReply | (() => never) }): FrontSource & { asks: FrontAsk[] } {
  const asks: FrontAsk[] = []
  return {
    name: "haiku",
    asks,
    async call(ask) {
      asks.push(ask)
      const a = answers[ask.op as "decide" | "brief"] ?? fail("off")
      return typeof a === "function" ? a() : a
    },
  }
}

function input(raw: string, src: FrontSource | null, over: Partial<FrontStageInput> = {}): FrontStageInput {
  const gate = gateFor(raw)
  return {
    gate,
    packs: PACKS,
    original: raw,
    hasRefs: false,
    wantBrief: gate.loose,
    lang: "en",
    source: src,
    rerun: async (dept) => gateFor(raw, PACKS, dept),
    splitAllowed: async () => true,
    ...over,
  }
}

test("the fixtures say what the tests assume", () => {
  assert.equal(gateFor(HI).dept, null)
  assert.equal(gateFor(HI).loose, true)
  const nf = gateFor(NO_FORMULA)
  assert.equal(nf.dept, "tech")
  assert.equal(nf.formula, null)
  const placed = gateFor(PLACED)
  assert.ok(placed.dept && placed.formula && !placed.loose)
  assert.equal(gateLeftOpen(placed), false)
  assert.equal(gateLeftOpen(nf), true)
  assert.equal(gateLeftOpen(gateFor(HI)), true)
  assert.equal(gateFor(OPEN_ASK).dept, null)
})

// ---- when it is asked --------------------------------------------------------------------------------

test("a message the gate placed clearly makes no call", async () => {
  const src = source({ decide: decide({ kind: "answer", reply: "hello" }) })
  const out = await frontStage(input(PLACED, src))
  assert.equal(src.asks.length, 0)
  assert.equal(out.kind, "run")
  assert.equal(out.note?.reason, "placed")
  assert.equal(out.gate.dept, "tech")
})

test("no source means no call and no note: the send is what it was", async () => {
  const out = await frontStage(input(HI, null))
  assert.deepEqual([out.kind, out.note], ["run", null])
  assert.equal(out.kind === "run" ? out.brief : "x", null)
})

test("a filled formula and an empty text are never sent", async () => {
  const src = source({ decide: decide({ kind: "answer", reply: "hi" }) })
  await frontStage(input("## Task\nfix the thing\n\n## Context\nx", src))
  await frontStage(input("   ", src))
  assert.equal(src.asks.length, 0)
})

test("text over the server's limit is not sent", async () => {
  const src = source({ decide: decide({ kind: "unsure" }) })
  const out = await frontStage(input("a ".repeat(TEXT_MAX / 2 + 1), src))
  assert.equal(src.asks.length, 0)
  assert.equal(out.note?.reason, "too_long")
})

// ---- each kind of decision ---------------------------------------------------------------------------

test("answer: shown as the reply, when the gate found no department and no formula", async () => {
  const src = source({ decide: decide({ kind: "answer", reply: "  Hello! How can I help?  " }), brief: brief() })
  const out = await frontStage(input(HI, src))
  assert.equal(out.kind, "answer")
  if (out.kind !== "answer") return
  assert.equal(out.reply, "Hello! How can I help?")
  assert.equal(out.note.applied, "answer")
  assert.equal(out.note.source, "haiku")
  assert.equal(out.note.ms, 640)
  // The loose text asked for a brief in the same wait.
  assert.deepEqual(src.asks.map((a) => a.op).sort(), ["brief", "decide"])
})

test("answer: never over real work", async () => {
  const src = source({ decide: decide({ kind: "answer", reply: "Sure, done!" }) })
  const out = await frontStage(input(NO_FORMULA, src))
  assert.equal(out.kind, "run")
  assert.equal(out.note?.kind, "answer")
  assert.equal(out.note?.reason, "gate_placed")
  assert.equal(out.note?.applied, null)
  // References attached are work too, and so is an answer with no words.
  const refs = await frontStage(input(HI, source({ decide: decide({ kind: "answer", reply: "hello" }) }), { hasRefs: true }))
  assert.equal(refs.kind, "run")
  const empty = await frontStage(input(HI, source({ decide: decide({ kind: "answer", reply: "   " }) })))
  assert.equal(empty.kind, "run")
})

test("delegate: fills the department the gate left open, and the route that department has", async () => {
  const src = source({ decide: decide({ kind: "delegate", dept: "sales", route: "plan" }) })
  const out = await frontStage(input(OPEN_ASK, src, { wantBrief: false }))
  assert.equal(out.kind, "run")
  assert.equal(out.gate.dept, "sales")
  assert.equal(out.gate.usedDept, "sales")
  assert.equal(out.gate.route, "plan")
  assert.equal(out.gate.mode, "plan")
  assert.ok(out.gate.why.includes("front:haiku"))
  assert.equal(out.note?.applied, "dept sales")
  assert.equal(src.asks.length, 1, "no brief when the text is not loose enough to refine")
  // `do` means the working route of that name.
  const doing = await frontStage(input(OPEN_ASK, source({ decide: decide({ kind: "delegate", dept: "marketing", route: "do" }) }), { wantBrief: false }))
  assert.equal([doing.gate.dept, doing.gate.route, doing.gate.mode].join(), "marketing,do,auto")
  assert.equal(doing.note?.applied, "dept marketing · route do")
})

test("the gate's own department stands over the model's; the request tells the model which", async () => {
  const src = source({ decide: decide({ kind: "delegate", dept: "sales", route: "do" }) })
  const out = await frontStage(input(NO_FORMULA, src))
  assert.equal(src.asks.find((a) => a.op === "decide")?.dept, "tech")
  assert.equal(out.gate.dept, "tech")
  assert.equal(out.gate.usedDept, "tech")
  assert.equal(out.note?.applied, "route do")
})

test("the gate's own formula stands: a formula that names its route keeps it", async () => {
  const placed = { ...gateFor("make a reel for mkan"), loose: true }
  assert.equal(placed.formula, "video.reel.footage")
  const keeps = packFor(PACKS, "video")!.formulas!.find((f) => f.id === placed.formula)!.route
  assert.ok(keeps, "the fixture's formula names a route")
  const out = await frontStage({ ...input("make a reel for mkan", source({ decide: decide({ kind: "delegate", dept: "tech", route: keeps === "plan" ? "quick" : "plan" }) })), gate: placed, wantBrief: false })
  assert.equal(out.gate.formula, "video.reel.footage")
  assert.equal(out.gate.dept, "video")
  assert.equal(out.gate.route, placed.route)
})

test("delegate to a department this person is not authorised for falls back to the gate", async () => {
  const mine = PACKS.filter((p) => p.department !== "sales")
  const src = source({ decide: decide({ kind: "delegate", dept: "sales", route: "plan" }) })
  const gate = gateFor(OPEN_ASK, mine)
  const out = await frontStage(input(OPEN_ASK, src, { gate, packs: mine, wantBrief: false, rerun: async (d) => gateFor(OPEN_ASK, mine, d) }))
  assert.equal(out.kind, "run")
  assert.equal(out.gate.dept, null)
  assert.equal(out.gate.usedDept, "tech")
  assert.equal(out.note?.reason, "unauthorised")
  assert.equal(out.note?.applied, null)
})

test("a route the department has no such meaning for is not used", async () => {
  const packs = PACKS.map((p) => ({ ...p, routes: p.routes.filter((r) => r.id !== "quick") }))
  const gate = gateFor(NO_FORMULA, packs)
  const out = await frontStage(input(NO_FORMULA, source({ decide: decide({ kind: "delegate", dept: "tech", route: "quick" }) }), { gate, packs }))
  assert.equal(out.gate.route, gate.route)
  assert.equal(out.note?.reason, "no_route")
  assert.equal(routeFor(packFor(PACKS, "tech"), "quick")?.id, "quick")
  assert.equal(routeFor(packs.find((p) => p.department === "tech"), "quick"), null)
  assert.equal(routeFor(packFor(PACKS, "tech"), "plan")?.mode, "plan")
  assert.equal(routeFor(packFor(PACKS, "tech"), "do")?.mode, "auto")
  assert.equal(routeFor(null, "do"), null)
})

test("split: opens the card when this department may be split", async () => {
  const asked: string[] = []
  const src = source({ decide: decide({ kind: "split" }), brief: brief() })
  const out = await frontStage(input(OPEN_ASK, src, { splitAllowed: async (d) => (asked.push(d), true) }))
  assert.equal(out.kind, "split")
  assert.deepEqual(asked, ["tech"], "asked about the department the chat is in")
  assert.equal(out.note?.applied, "split")
})

test("split: a private department's chat is never offered one, and goes on its way", async () => {
  const src = source({ decide: decide({ kind: "split" }), brief: brief() })
  const out = await frontStage(input(OPEN_ASK, src, { splitAllowed: async () => false }))
  assert.equal(out.kind, "run")
  assert.equal(out.note?.kind, "split")
  assert.equal(out.note?.reason, "private")
  // The brief still shapes the send that goes on.
  assert.ok(out.kind === "run" && out.brief?.includes("Fix the login bug"))
  // A check that fails reads as not allowed.
  const broke = await frontStage(input(OPEN_ASK, source({ decide: decide({ kind: "split" }) }), { splitAllowed: async () => { throw new Error("x") } }))
  assert.equal(broke.kind, "run")
  // And text the planner would refuse is not split.
  const long = "word ".repeat(SPLIT_MAX / 5 + 10)
  const big = await frontStage(input(long, source({ decide: decide({ kind: "split" }) }), { splitAllowed: async () => true }))
  assert.equal(big.kind, "run")
  assert.equal(big.note?.reason, "too_long")
})

test("unsure: today's path, nothing changed", async () => {
  const gate = gateFor(OPEN_ASK)
  const out = await frontStage(input(OPEN_ASK, source({ decide: decide({ kind: "unsure" }), brief: fail("off") })))
  assert.equal(out.kind, "run")
  assert.deepEqual(out.gate, gate)
  assert.equal(out.kind === "run" ? out.brief : "x", null)
  assert.equal(out.note?.kind, "unsure")
})

// ---- failures ----------------------------------------------------------------------------------------

test("offline, a timeout, { ok: false } and a thrown error each leave the send as it was", async () => {
  for (const reason of ["offline", "timeout", "capped", "setting", "no_token"]) {
    const src = source({ decide: fail(reason), brief: fail(reason) })
    const out = await frontStage(input(HI, src))
    assert.equal(out.kind, "run", reason)
    assert.deepEqual(out.gate, gateFor(HI), reason)
    assert.equal(out.kind === "run" ? out.brief : "x", null, reason)
    assert.match(out.note?.reason ?? "", new RegExp(reason))
  }
  const boom = source({ decide: () => { throw new Error("ipc") }, brief: () => { throw new Error("ipc") } })
  const out = await frontStage(input(HI, boom))
  assert.equal(out.kind, "run")
  assert.equal(out.kind === "run" ? out.brief : "x", null)
  assert.match(out.note?.reason ?? "", /error/)
})

test("a decision of an unknown kind is today's path", async () => {
  const out = await frontStage(input(HI, source({ decide: decide({ kind: "teleport" as never }) })))
  assert.equal(out.kind, "run")
  assert.deepEqual(out.gate, gateFor(HI))
})

// ---- the brief ---------------------------------------------------------------------------------------

test("a usable brief is the task, the details, the open questions and always the person's own words", async () => {
  const words = "login is broken for  ahmed   please look"
  const src = source({ decide: decide({ kind: "unsure" }), brief: brief({ task: "Find why Ahmed cannot log in", details: ["reported today"], missing: ["which school?", "which browser?"] }) })
  const out = await frontStage(input(words, src, { wantBrief: true }))
  assert.equal(out.kind, "run")
  const text = out.kind === "run" ? out.brief ?? "" : ""
  assert.ok(text.startsWith("Find why Ahmed cannot log in"))
  assert.ok(text.includes("- reported today"))
  assert.ok(text.includes("- which school?") && text.includes("- which browser?"))
  assert.ok(text.includes(words), "the original words, byte for byte")
  assert.ok(!/^##\s*Task/im.test(text), "enhance puts it under Task: no heading of its own")
  assert.equal(out.note?.applied, "brief")
})

test("the brief works when the decision does not, and its absence leaves refine to run", async () => {
  const onlyBrief = await frontStage(input(HI, source({ decide: fail("timeout"), brief: brief() })))
  assert.equal(onlyBrief.kind, "run")
  assert.ok(onlyBrief.kind === "run" && onlyBrief.brief)
  const unusable = await frontStage(input(HI, source({ decide: decide({ kind: "unsure" }), brief: brief({ task: "  " }) })))
  assert.ok(unusable.kind === "run" && unusable.brief === null)
  assert.equal(unusable.note?.reason, "bad_reply")
})

test("no brief is asked for a text that is not loose, or when no refine is available", async () => {
  const src = source({ decide: decide({ kind: "unsure" }), brief: brief() })
  await frontStage(input(NO_FORMULA, src, { wantBrief: false }))
  assert.deepEqual(src.asks.map((a) => a.op), ["decide"])
})

test("the brief is in Arabic labels for an Arabic ask", () => {
  const text = briefText({ task: "ابحث", details: [], missing: ["أي مدرسة؟"] }, "كلامي", true)
  assert.ok(text.includes("أسئلة مفتوحة") && text.includes("- أي مدرسة؟") && text.includes("كلامي"))
})

// ---- after an answer ----------------------------------------------------------------------------------

test("what follows an answered turn is a first message again; what follows a real turn is not", () => {
  const answered = [{ front: "answer" }, { front: "answer" }]
  assert.equal(isFresh(answered, null), true)
  assert.equal(isFresh([], null), true)
  assert.equal(isFresh([...answered, { front: "split" }], null), true)
  assert.equal(isFresh([{}, {}], null), false)
  assert.equal(isFresh([...answered, {}, {}], null), false)
  assert.equal(isFresh([{ result: { source: "x" } }], null), true)
  assert.equal(isFresh(answered, "session-1"), false, "a session means a run happened")
})

// ---- the reply from Rust -------------------------------------------------------------------------------

test("a reply from Rust is checked before it is used", () => {
  assert.deepEqual(sane({ ok: false, reason: "timeout", ms: 12000 }), { ok: false, reason: "timeout", ms: 12000 })
  assert.deepEqual(sane(null), fail("bad_reply"))
  assert.deepEqual(sane({ ok: "yes" }), fail("bad_reply"))
  assert.deepEqual(sane({ ok: false }), { ok: false, reason: "bad_reply", ms: 0 })
  assert.deepEqual(sane({ ok: true, op: "decide" }), fail("bad_reply"))
  assert.deepEqual(sane({ ok: true, op: "split", steps: "no" }), fail("bad_reply"))
  const good = sane({ ok: true, op: "brief", brief: { task: "t", details: [], missing: [] }, ms: 5.4 })
  assert.equal(good.ok && good.op, "brief")
  assert.equal(good.ms, 5)
})
