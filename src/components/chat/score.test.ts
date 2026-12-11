// node --test src/components/chat/score.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { makeCtx } from "./context-vector.ts"
import { DEFAULT_WEIGHTS, explain, familyOf, fillVars, rank, type BoardCandidate } from "./score.ts"
import type { HomeOption } from "./options.ts"

const NOW = Date.parse("2026-12-05T12:00:00Z")
const zero = { waiting: 0, continue: 0, sprint: 0, drive: 0, due: 0, habit: 0, repo: 0 }
const cand = (over: Partial<BoardCandidate> & { id: string }): BoardCandidate => ({
  kind: "formula", action: "fill", role: "start", label: { en: over.id, ar: over.id }, icon: null, route: null, lane: null,
  set: {}, prompt: null, open: null, exec: null, repos: [], subs: [], blocks: [], terms: [], base: { ...zero }, why: [], health_only: false,
  ...over,
})
const ids = (o: { id: string }[]) => o.map((x) => x.id)
const run = (cands: BoardCandidate[], ctx = makeCtx({ dept: "tech", repo: "kun" }), extras: Partial<Parameters<typeof rank>[3]> = {}) =>
  rank(cands, ctx, DEFAULT_WEIGHTS, { nowMs: NOW, ...extras })

// Four flat candidates with equal base: only the context decides.
const four = [
  cand({ id: "a.web", subs: ["web"], terms: ["landing page"] }),
  cand({ id: "b.api", subs: ["api"], terms: ["endpoint"] }),
  cand({ id: "c.mail", blocks: ["mail"], terms: ["inbox"] }),
  cand({ id: "d.cal", blocks: ["calendar"], terms: ["meeting"] }),
]

test("with no focus the order is deterministic: ties break on id", () => {
  assert.deepEqual(ids(run(four)), ["a.web", "b.api", "c.mail"])
})

test("re-ranks when ONLY the sub changes", () => {
  const web = ids(run(four, makeCtx({ dept: "tech", repo: "kun", sub: "web" })))
  const api = ids(run(four, makeCtx({ dept: "tech", repo: "kun", sub: "api" })))
  assert.equal(web[0], "a.web")
  assert.equal(api[0], "b.api")
  assert.notDeepEqual(web, api)
})

test("a sub named in a candidate's terms counts too", () => {
  const c = [cand({ id: "z.x", terms: ["web", "site"] }), cand({ id: "a.y" })]
  assert.equal(run(c, makeCtx({ sub: "web" }))[0]!.id, "z.x")
})

test("re-ranks when ONLY the block changes", () => {
  const mail = run(four, makeCtx({ dept: "tech", repo: "kun", block: "mail" }))
  const cal = run(four, makeCtx({ dept: "tech", repo: "kun", block: "calendar" }))
  assert.equal(mail[0]!.id, "c.mail")
  assert.equal(cal[0]!.id, "d.cal")
  assert.ok(mail[0]!.why.some((w) => w.startsWith("block: mail")))
})

test("re-ranks when ONLY the target changes", () => {
  const lanes = [
    cand({ id: "a.research", lane: "research" }),
    cand({ id: "b.build", lane: "build" }),
    cand({ id: "c.work", lane: "work" }),
  ]
  const base = makeCtx({ dept: "tech", repo: "kun" })
  const driver = ids(run(lanes, { ...base, target: { kind: "driver", id: "codex" } }))
  const seat = ids(run(lanes, { ...base, target: { kind: "seat", id: "chatgpt" } }))
  const kun = ids(run(lanes, base))
  assert.deepEqual(driver, ["b.build", "c.work", "a.research"])
  assert.deepEqual(seat, ["a.research", "b.build", "c.work"])
  assert.deepEqual(kun, ["a.research", "b.build", "c.work"], "kun fits all lanes equally: id order")
})

test("typed terms re-rank the same way toggles do", () => {
  const out = run(four, makeCtx({ typed: ["endpoint"] }))
  assert.equal(out[0]!.id, "b.api")
  assert.equal(out[0]!.sig.typed, 1)
})

test("the issue signal needs a prompt that uses {issue}, and the issue", () => {
  const c = [cand({ id: "a.x" }), cand({ id: "z.fix", kind: "quick", action: "prompt", prompt: "Fix {issue}" })]
  assert.equal(run(c)[0]!.id, "a.x")
  const out = run(c, makeCtx({ issue: "databayt/kun#7" }))
  assert.equal(out[0]!.id, "z.fix")
  assert.equal(out[0]!.prompt, "Fix databayt/kun#7")
})

test("turn items are scored, not pinned", () => {
  const turn: HomeOption = { key: "turn.one", formula: "turn.one", logId: "turn.one", label: "Continue", icon: null, set: {}, prompt: null, route: null, refine: false, labelEn: "Continue" }
  // A strong sprint candidate (3 + 2) outranks a waiting turn item? waiting weight 5 wins by default...
  const strong = cand({ id: "s.sprint", base: { ...zero, sprint: 1, drive: 1, due: 1, continue: 1 } }) // 3+2+2+3 = 10
  const out = run([strong], makeCtx(), { turn: [turn] })
  assert.deepEqual(ids(out), ["s.sprint", "turn.one"], "the turn item (5) sits below the board's 10: not pinned first")
  assert.equal(out[1]!.sig.waiting, 1)
  assert.equal(out[1]!.role, "waiting")
  // And it does lead when nothing beats it.
  assert.equal(run([cand({ id: "q.idle" })], makeCtx(), { turn: [turn] })[0]!.id, "turn.one")
})

test("a turn item the board already has gains waiting instead of duplicating", () => {
  const turn: HomeOption = { key: "a.web", formula: "a.web", logId: "a.web", label: "Web", icon: null, set: {}, prompt: null, route: null, refine: false, labelEn: "Web" }
  const out = run(four, makeCtx(), { turn: [turn] })
  assert.equal(ids(out).filter((i) => i === "a.web").length, 1)
  assert.equal(out[0]!.id, "a.web")
  assert.equal(out[0]!.sig.waiting, 1)
})

test("diversity: at most two from one family while others exist", () => {
  const c = [
    cand({ id: "video.film.plan", base: { ...zero, sprint: 1 } }),
    cand({ id: "video.film.cut", base: { ...zero, sprint: 1 } }),
    cand({ id: "video.film.render", base: { ...zero, sprint: 1 } }),
    cand({ id: "sales.quote" }),
  ]
  assert.deepEqual(ids(run(c)), ["video.film.cut", "video.film.plan", "sales.quote"])
  // With nothing else left the family backfills.
  assert.equal(run(c.slice(0, 3)).length, 3)
  assert.equal(familyOf("video.film.plan"), "video.film")
  assert.equal(familyOf("solo"), "solo")
})

test("a prompt with an unfilled variable is dropped; filled ones are substituted", () => {
  const c = [
    cand({ id: "q.block", kind: "quick", action: "prompt", prompt: "Review the {block} block of {repo}" }),
    cand({ id: "q.plain", kind: "quick", action: "prompt", prompt: "Hello" }),
  ]
  assert.deepEqual(ids(run(c, makeCtx({ repo: "kun" }))), ["q.plain"])
  const out = run(c, makeCtx({ repo: "kun", block: "mail" }))
  assert.equal(out.find((o) => o.id === "q.block")!.prompt, "Review the mail block of kun")
  assert.equal(out[0]!.id, "q.block", "a prompt that names the block scores for it")
  assert.equal(fillVars("{sub}", makeCtx({})), null)
})

test("server base signals are weighted; dismiss and stale subtract", () => {
  const c = [cand({ id: "a.x", base: { ...zero, sprint: 1 } }), cand({ id: "b.y", base: { ...zero, sprint: 1 } })]
  assert.equal(run(c)[0]!.id, "a.x")
  const log = [{ id: "a.x", picks: 0, dismissals: 1, shown: 1, lastDismissMs: NOW - 86_400_000, picksHere: 0, lastPickMs: 0 }]
  const out = run(c, makeCtx(), { log })
  assert.equal(out[0]!.id, "b.y")
  assert.equal(out[1]!.sig.dismiss, 1)
  // An old dismissal no longer counts.
  const old = run(c, makeCtx(), { log: [{ ...log[0]!, lastDismissMs: NOW - 8 * 86_400_000 }] })
  assert.equal(old[0]!.id, "a.x")
  // Shown three times, never picked.
  const stale = run(c, makeCtx(), { log: [{ id: "a.x", picks: 0, dismissals: 0, shown: 3, lastDismissMs: 0, picksHere: 0, lastPickMs: 0 }] })
  assert.equal(stale[0]!.id, "b.y")
  assert.equal(stale[1]!.sig.stale, 1)
  const picked = run(c, makeCtx(), { log: [{ id: "a.x", picks: 1, dismissals: 0, shown: 5, lastDismissMs: 0, picksHere: 0, lastPickMs: 0 }] })
  assert.equal(picked[0]!.id, "a.x")
})

test("pool prompts join as prompt candidates and lift a matching candidate", () => {
  const pool = [{ text: "deploy kun to production", count: 9, lastMs: NOW - 86_400_000 }]
  const c = [cand({ id: "a.x" }), cand({ id: "z.deploy", terms: ["deploy"] })]
  const out = run(c, makeCtx(), { pool })
  const z = out.find((o) => o.id === "z.deploy")!
  assert.ok(z.sig.pool > 0)
  assert.ok(out.findIndex((o) => o.id === "z.deploy") < out.findIndex((o) => o.id === "a.x"), "the matching candidate outranks the plain one")
  const p = out.find((o) => o.kind === "prompt")!
  assert.equal(p.prompt, "deploy kun to production")
  assert.equal(p.refine, true)
})

test("open and run options carry their targets; labels follow the language", () => {
  const c = [
    cand({ id: "app.sales", kind: "quick", action: "open", open: "/sales", label: { en: "Sales", ar: "المبيعات" } }),
    cand({ id: "app.tool", kind: "quick", action: "run", exec: { argv: ["node", "x.mjs"] } }),
  ]
  const en = run(c)
  assert.equal(en.find((o) => o.id === "app.sales")!.open, "/sales")
  assert.equal(en.find((o) => o.id === "app.sales")!.label, "Sales")
  assert.deepEqual(en.find((o) => o.id === "app.tool")!.exec, { argv: ["node", "x.mjs"] })
  assert.equal(run(c, makeCtx({ lang: "ar" })).find((o) => o.id === "app.sales")!.label, "المبيعات")
})

test("health-only candidates show only when the machine is not green", () => {
  const c = [cand({ id: "h.fix", health_only: true }), cand({ id: "z.other" })]
  assert.deepEqual(ids(run(c, makeCtx({ health: "green" }))), ["z.other"])
  assert.deepEqual(ids(run(c, makeCtx({ health: "red" }))), ["h.fix", "z.other"])
})

test("rank is pure: the same input gives the same output, and input is untouched", () => {
  const before = JSON.stringify(four)
  const a = run(four, makeCtx({ sub: "web" }))
  const b = run(four, makeCtx({ sub: "web" }))
  assert.deepEqual(a, b)
  assert.equal(JSON.stringify(four), before)
})

test("explain gives one short line per option with its reasons", () => {
  const out = run(four, makeCtx({ block: "mail" }))
  const lines = explain(out)
  assert.equal(lines.length, out.length)
  assert.match(lines[0]!, /^1\. c\.mail \(c\.mail\) · \d+\.\d · .*block: mail/)
})

test("at most one 'For you' row among the three, however high it scores", () => {
  const turn = (id: string): HomeOption => ({ key: id, formula: null, logId: id, label: id, icon: null, set: {}, prompt: `do ${id}`, route: null, refine: true, labelEn: id })
  const out = run([cand({ id: "a.x" }), cand({ id: "b.y" })], makeCtx({ dept: "tech" }), { turn: [turn("t1"), turn("t2"), turn("t3")] })
  assert.equal(out.filter((o) => o.id.startsWith("t")).length, 1)
  assert.deepEqual(ids(out).slice(1), ["a.x", "b.y"])
})

test("re-ranks when ONLY the effort or model changes", () => {
  const lanes = [cand({ id: "a.research", lane: "research" }), cand({ id: "b.judge", lane: "judge" }), cand({ id: "c.build", lane: "build" })]
  const base = makeCtx({ dept: "tech", repo: "kun" })
  assert.equal(run(lanes, { ...base, effort: "high" })[0]!.id, "b.judge")
  assert.equal(run(lanes, { ...base, effort: "low" })[0]!.id, "a.research")
  assert.equal(run(lanes, { ...base, model: "sonnet" })[0]!.id, "c.build")
})

test("re-ranks when ONLY a gear pick changes", () => {
  const c = [cand({ id: "a.deploy", terms: ["deploy"] }), cand({ id: "b.fix", terms: ["fix bug"] })]
  const base = makeCtx({ dept: "tech" })
  assert.equal(run(c, { ...base, gearPicks: { kind: "Fix a bug" } })[0]!.id, "b.fix")
  assert.equal(run(c, { ...base, gearPicks: { kind: "Deploy" } })[0]!.id, "a.deploy")
})

test("a picked block with no block data still lifts code work by half", () => {
  const c = [cand({ id: "a.research", lane: "research" }), cand({ id: "b.build", lane: "build" })]
  assert.equal(run(c, makeCtx({ dept: "tech", block: "atom" }))[0]!.id, "b.build")
})

// ---- sprint urgency: the person's own open tasks, a little higher as the end or the due date nears ----------------

import { urgencyByFormula, urgencyOf } from "./score.ts"

test("urgencyOf: 0 a week away or more, rising evenly, 1 on the day and past it, the nearer of due and sprint end", () => {
  const now = Date.parse("2026-12-08T12:00:00Z")
  assert.equal(urgencyOf({ due: null }, "2026-12-30", now), 0)
  assert.equal(urgencyOf({ due: null }, null, now), 0)
  assert.equal(urgencyOf({ due: "2026-12-08" }, null, now) > 0.9, true)
  assert.equal(urgencyOf({ due: "2026-12-01" }, null, now), 1)
  assert.equal(urgencyOf({ due: null }, "2026-12-12", now) < urgencyOf({ due: "2026-12-10" }, "2026-12-30", now), true)
  assert.equal(urgencyOf({ due: "2026-12-14" }, "2026-12-30", now), urgencyOf({ due: "2026-12-14" }, null, now))
})

test("the own open task's formula ranks a little higher near the end; another person's, a done task and no sprint change nothing", () => {
  const flat = [cand({ id: "a.one" }), cand({ id: "b.two" }), cand({ id: "c.three" }), cand({ id: "d.four" })]
  const sp = (over: object = {}) => ({ end: "2026-12-10", login: "Abdout", tasks: [{ formula: "d.four", owner: "abdout", due: null, state: "todo", ...over }] })
  const base = run(flat, undefined, { sprint: null })
  assert.deepEqual(ids(base), ["a.one", "b.two", "c.three"])
  const lifted = run(flat, undefined, { sprint: sp() })
  assert.equal(lifted[0]!.id, "d.four")
  assert.ok(lifted[0]!.why.includes("your task, due soon"))
  assert.equal(lifted[0]!.sig.urgent! <= 1, true)
  assert.deepEqual(ids(run(flat, undefined, { sprint: sp({ owner: "aseel" }) })), ids(base))
  assert.deepEqual(ids(run(flat, undefined, { sprint: sp({ state: "done" }) })), ids(base))
  assert.deepEqual(ids(run(flat, undefined, { sprint: { ...sp(), end: "2027-03-01" } })), ids(base))
  // Deterministic: the same clock gives the same order.
  assert.deepEqual(ids(run(flat, undefined, { sprint: sp() })), ids(lifted))
  assert.equal(urgencyByFormula(null, NOW).size, 0)
})

// ---- the sentence signal: the station's reader of the typed draft -------------------------------------------------

import { SENTENCE_FLOOR } from "./score.ts"

test("sentence: a read score lifts its formula into the three, and says so in the why list", () => {
  const flat = [cand({ id: "a.one" }), cand({ id: "b.two" }), cand({ id: "c.three" }), cand({ id: "d.four" })]
  assert.deepEqual(ids(run(flat)), ["a.one", "b.two", "c.three"])
  const out = run(flat, undefined, { read: [{ id: "d.four", score: 0.62 }] })
  assert.equal(out[0]!.id, "d.four")
  assert.equal(out[0]!.sig.sentence, 0.62)
  assert.ok(out[0]!.why.includes("sentence: 0.62"))
  const none = run(flat).find((o) => o.id === "a.one")!.score // the same candidate, no read: only the sentence differs
  assert.equal(out[0]!.score, Math.round((none + DEFAULT_WEIGHTS.sentence! * 0.62) * 1e6) / 1e6)
})

test("sentence: a score at or under the floor, and a score of a formula the board lacks, add nothing", () => {
  const flat = [cand({ id: "a.one" }), cand({ id: "b.two" }), cand({ id: "c.three" }), cand({ id: "d.four" })]
  const base = ids(run(flat))
  const low = run(flat, undefined, { read: [{ id: "d.four", score: SENTENCE_FLOOR }, { id: "z.none", score: 0.9 }] })
  assert.deepEqual(ids(low), base)
  assert.ok(low.every((o) => o.sig.sentence === 0 && !o.why.some((w) => w.startsWith("sentence"))))
})

test("sentence: no read means the order and the scores are exactly as before", () => {
  const before = run(four, makeCtx({ dept: "tech", repo: "kun", sub: "web", typed: ["endpoint"] }))
  for (const read of [undefined, [], [{ id: "d.cal", score: 0 }]]) {
    const out = run(four, makeCtx({ dept: "tech", repo: "kun", sub: "web", typed: ["endpoint"] }), { read })
    assert.deepEqual(out.map((o) => [o.id, o.score]), before.map((o) => [o.id, o.score]))
  }
})

test("sentence: a quick action or a pool prompt is not a formula and gets 0; a weight of 0 turns it off", () => {
  const flat = [cand({ id: "a.one" }), cand({ id: "q.quick", kind: "quick", action: "prompt", prompt: "do it" }), cand({ id: "c.three" }), cand({ id: "d.four" })]
  const out = run(flat, undefined, { read: [{ id: "q.quick", score: 0.9 }], pool: [{ text: "ship the thing", count: 3, lastMs: NOW }] })
  assert.equal(out.find((o) => o.id === "q.quick")?.sig.sentence ?? 0, 0)
  const pool = rank(flat, makeCtx({}), DEFAULT_WEIGHTS, { nowMs: NOW, read: [{ id: "pool.ship-the-thing", score: 0.9 }], pool: [{ text: "ship the thing", count: 3, lastMs: NOW }] })
  assert.ok(pool.every((o) => o.sig.sentence === 0))
  const off = rank(flat, makeCtx({}), { ...DEFAULT_WEIGHTS, sentence: 0 }, { nowMs: NOW, read: [{ id: "d.four", score: 0.9 }] })
  assert.deepEqual(ids(off), ids(run(flat)))
})

// ---- the person's own picks, one row per formula, the top ten ----------------------------------------
const quick = (id: string, over: Partial<BoardCandidate> = {}) => cand({ id, kind: "quick", action: "prompt", prompt: `do ${id}`, ...over })
const logOf = (id: string, picks: number, picksHere: number, lastPickMs: number) => ({ id, picks, picksHere, lastPickMs, shown: 0, dismissals: 0, lastDismissMs: 0 })
const DAY = 86_400_000

test("picked: a quick action picked in its repo and sub rises there, and not in another repo", () => {
  const cs = [quick("quick.a.0"), quick("quick.b.0"), quick("quick.c.0"), quick("quick.d.0"), quick("quick.e.0")]
  const log = [logOf("quick.e.0", 3, 3, NOW - DAY)]
  const here = run(cs, makeCtx({ dept: "tech", repo: "kun", sub: "web" }), { log })
  assert.equal(here[0]!.id, "quick.e.0")
  assert.ok(here[0]!.why.includes("you use this here"))
  // Another context reads the log with no picks there: only the global half remains, still a lift but a smaller one.
  const there = run(cs, makeCtx({ dept: "tech", repo: "other", sub: "web" }), { log: [logOf("quick.e.0", 3, 0, NOW - DAY)] })
  const score = (r: ReturnType<typeof run>) => r.find((o) => o.id === "quick.e.0")!.score
  assert.ok(score(here) > score(there))
  assert.ok(there[0]!.why.length >= 0 && there.find((o) => o.id === "quick.e.0")!.why.includes("you use this"))
  assert.equal(run(cs, makeCtx({ dept: "tech", repo: "kun" }), { log: [] })[0]!.id, "quick.a.0")
})

test("picked: the lift fades with age", () => {
  const cs = [quick("quick.a.0")]
  const at = (days: number) => run(cs, undefined, { log: [logOf("quick.a.0", 3, 3, NOW - days * DAY)] })[0]!.score
  assert.ok(at(1) > at(30))
  assert.ok(at(30) > at(90))
})

test("picked: a formula keeps the station's habit, no client lift", () => {
  const f = cand({ id: "f.one" })
  const r = run([f], undefined, { log: [logOf("f.one", 3, 3, NOW)] })
  assert.equal(r[0]!.sig.picked, undefined)
})

test("one row per formula: two quick actions naming the same formula cannot both be in the top 3", () => {
  const cs = [
    quick("quick.a.0", { formula: "video.cut", base: { ...zero, habit: 1 } }),
    quick("quick.b.0", { formula: "video.cut", base: { ...zero, habit: 1 } }),
    quick("quick.c.0", { formula: "video.mix" }),
    quick("quick.d.0", { formula: null }),
  ]
  const top = ids(run(cs))
  assert.equal(top.filter((i) => i === "quick.a.0" || i === "quick.b.0").length, 1)
  // Nothing else left: both stay.
  assert.equal(run(cs.slice(0, 2)).length, 2)
})

test("three quick actions from different families fill 3 rows", () => {
  const cs = [quick("quick.a.0", { formula: "f.a" }), quick("tool.b.0", { formula: "f.b" }), quick("note.c.0", { formula: "f.c" })]
  assert.equal(run(cs).length, 3)
})

test("rank(..., 10) has the same first 3 as rank(..., 3) and returns more when there are more", () => {
  const cs = Array.from({ length: 14 }, (_, i) => quick(`quick.k${i % 5}.${i}`, { formula: i % 3 === 0 ? "same" : `f${i}`, terms: i % 4 === 0 ? ["web"] : [] }))
  const ctx = makeCtx({ dept: "tech", repo: "kun", sub: "web" })
  const three = rank(cs, ctx, DEFAULT_WEIGHTS, { nowMs: NOW })
  const ten = rank(cs, ctx, DEFAULT_WEIGHTS, { nowMs: NOW }, 10)
  assert.equal(three.length, 3)
  assert.equal(ten.length, 10)
  assert.deepEqual(ids(ten.slice(0, 3)), ids(three))
  assert.equal(new Set(ids(ten)).size, 10)
})

test("urgent reads the formula a quick action names", () => {
  const cs = [quick("quick.a.0"), quick("quick.b.0", { formula: "video.cut" })]
  const sprint = { end: "2026-12-06", login: "Abdout", tasks: [{ formula: "video.cut", owner: "abdout", due: null, state: "todo" }] }
  const plain = run(cs).find((o) => o.id === "quick.b.0")!
  const urgent = run(cs, undefined, { sprint }).find((o) => o.id === "quick.b.0")!
  assert.ok(urgent.score > plain.score)
  assert.ok(urgent.why.includes("your task, due soon"))
})
