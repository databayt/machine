// node --test src/components/chat/options.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { Board, BoardOption, QuickAction } from "../pack/types.ts"
import { MATCH_MIN, type HomeOption, homeOptions, iconKey, intentKey, intentRows, mergeHome, optionsFromBoard, optionsFromQuick, usableMatch } from "./options.ts"

const opt = (over: Partial<BoardOption>): BoardOption => ({
  role: "start",
  id: "video.film.plan",
  label_en: "New film",
  label_ar: "فيلم جديد",
  icon: "Film",
  route: "plan",
  record: "issue",
  score: 2,
  why: [],
  kind: "formula",
  prompt: null,
  set: {},
  data: null,
  ...over,
})
const board = (options: BoardOption[]): Board => ({ department: "video", repo: "hogwarts", options, error: null, sprint: null })
const quick = (over: Partial<QuickAction>): QuickAction => ({
  id: null,
  label_ar: "عرض",
  label_en: "Proposal",
  prompt: "Draft a proposal",
  description_en: "",
  description_ar: "",
  repos: [],
  route: null,
  subs: [],
  blocks: [],
  triggers: [],
  ...over,
})

test("board options keep the script's order, at most three, ids once", () => {
  const b = board([
    opt({ id: "a.one", label_en: "One" }),
    opt({ id: "a.one", label_en: "Again" }),
    opt({ id: "a.two", label_en: "Two" }),
    opt({ id: "a.three", label_en: "Three" }),
    opt({ id: "a.four", label_en: "Four" }),
  ])
  assert.deepEqual(optionsFromBoard(b, false).map((o) => o.label), ["One", "Two", "Three"])
})

test("a board whose first option carries a sprint why stays first: the board's order is the ranking", () => {
  const b = board([
    opt({ id: "sales.quote.school", label_en: "Quote a school", why: ["sprint: s3-sales-1"], score: 1 }),
    opt({ id: "sales.request.quote", label_en: "Quote a request", score: 9 }),
    opt({ id: "sales.lead.follow", label_en: "Follow up", score: 5 }),
  ])
  const out = homeOptions(b, [], "", false)
  assert.deepEqual(out.map((o) => o.formula), ["sales.quote.school", "sales.request.quote", "sales.lead.follow"], "a lower score does not move it")
  assert.equal(out[0]!.refine, false)
})

test("a board option carries its formula, slots, icon and route; a tap never refines", () => {
  const [o] = optionsFromBoard(board([opt({ id: "video.film.continue", set: { project: "p-v001" }, icon: "Play", route: "do" })]), false)
  assert.equal(o!.formula, "video.film.continue")
  assert.equal(o!.logId, "video.film.continue")
  assert.deepEqual(o!.set, { project: "p-v001" })
  assert.equal(o!.icon, "Play")
  assert.equal(o!.route, "do")
  assert.equal(o!.refine, false)
  assert.equal(o!.prompt, null)
})

test("labels follow the language and fall back to the other one, then the id", () => {
  assert.equal(optionsFromBoard(board([opt({})]), true)[0]!.label, "فيلم جديد")
  assert.equal(optionsFromBoard(board([opt({ label_ar: "" })]), true)[0]!.label, "New film")
  assert.equal(optionsFromBoard(board([opt({ label_ar: "", label_en: "" })]), true)[0]!.label, "video.film.plan")
  assert.equal(optionsFromBoard(board([opt({})]), true)[0]!.labelEn, "New film")
})

test("an empty or missing board falls back to today's quick actions", () => {
  const q = [quick({ label_en: "A", prompt: "a" }), quick({ label_en: "B", prompt: "b", repos: ["hogwarts"] })]
  for (const b of [null, board([])]) {
    const out = homeOptions(b, q, "", false)
    assert.deepEqual(out.map((o) => o.label), ["A"], "no repo: the any-repo actions")
    assert.equal(out[0]!.formula, null)
    assert.equal(out[0]!.refine, true, "a quick action still goes through refine")
    assert.equal(out[0]!.prompt, "a")
  }
  assert.deepEqual(homeOptions(board([]), q, "hogwarts", false).map((o) => o.label), ["B"], "the repo's own actions win")
  assert.deepEqual(homeOptions(null, q, "mkan", false).map((o) => o.label), ["A"], "no action for the repo: any-repo ones")
  assert.equal(homeOptions(board([opt({})]), q, "", false)[0]!.formula, "video.film.plan", "a non-empty board wins")
})

test("quick actions are capped at three and carry their id and route for the log", () => {
  const q = ["a", "b", "c", "d"].map((x) => quick({ label_en: x, prompt: x, id: x === "a" ? "video.reel.footage" : null, route: x === "a" ? "do" : null }))
  const out = optionsFromQuick(q, "", false)
  assert.equal(out.length, 3)
  assert.equal(out[0]!.logId, "video.reel.footage")
  assert.equal(out[0]!.route, "do")
  assert.equal(out[1]!.logId, null)
  assert.equal(new Set(out.map((o) => o.key)).size, 3)
})

test("icon names are matched without their case, suffix or dashes", () => {
  assert.equal(iconKey("Play"), "play")
  assert.equal(iconKey("PlayIcon"), "play")
  assert.equal(iconKey("scroll-text"), "scrolltext")
  assert.equal(iconKey("ScrollText"), "scrolltext")
  assert.equal(iconKey(null), "")
})

test("typed text is filled by the station only with an id and enough confidence", () => {
  assert.equal(MATCH_MIN, 0.6)
  assert.equal(usableMatch({ id: "video.film.plan", confidence: 0.92 }), true)
  assert.equal(usableMatch({ id: "video.film.plan", confidence: 0.6 }), true)
  assert.equal(usableMatch({ id: "video.film.plan", confidence: 0.59 }), false)
  assert.equal(usableMatch({ id: null, confidence: 0.99 }), false)
  assert.equal(usableMatch({ id: "x.y", confidence: Number.NaN }), false)
  assert.equal(usableMatch(null), false)
})

const row = (key: string, over: Partial<HomeOption> = {}): HomeOption => ({
  key,
  formula: null,
  logId: null,
  label: key,
  icon: null,
  set: {},
  prompt: key,
  route: null,
  refine: false,
  labelEn: key,
  ...over,
})

test("a quick option of the board is a refined prompt row with its own id as the log id", () => {
  const [q, f] = optionsFromBoard(
    board([
      opt({ id: "tech.audit.block", kind: "quick", prompt: "  Audit the admission block  ", label_en: "Audit", icon: "Search", route: "plan" }),
      opt({ id: "tech.fix.bug", label_en: "Fix" }),
    ]),
    false,
  )
  assert.deepEqual(
    { formula: q!.formula, logId: q!.logId, prompt: q!.prompt, refine: q!.refine, route: q!.route, set: q!.set, key: q!.key },
    { formula: null, logId: "tech.audit.block", prompt: "Audit the admission block", refine: true, route: "plan", set: {}, key: "tech.audit.block" },
  )
  assert.equal(f!.formula, "tech.fix.bug")
  assert.equal(f!.refine, false)
  // A quick option with no prompt cannot be tapped: it is skipped.
  assert.deepEqual(optionsFromBoard(board([opt({ id: "a.b", kind: "quick", prompt: null })]), false), [])
})

test("mergeHome: the turn leads, then the board in its order, and the pool only fills what the board left", () => {
  const turn = [row("turn:1")]
  const pool = [row("pool:a"), row("pool:b")]
  const full = [row("b1"), row("b2"), row("b3")]
  assert.deepEqual(mergeHome(turn, pool, full).map((o) => o.key), ["turn:1", "b1", "b2"])
  assert.deepEqual(mergeHome([], pool, full).map((o) => o.key), ["b1", "b2", "b3"], "a full board takes every slot")
  assert.deepEqual(mergeHome([], pool, [row("b1")]).map((o) => o.key), ["b1", "pool:a", "pool:b"])
  assert.deepEqual(mergeHome(turn, pool, [row("b1")]).map((o) => o.key), ["turn:1", "b1", "pool:a"])
  assert.deepEqual(mergeHome([], [], [row("b1"), row("b1")]).map((o) => o.key), ["b1"], "keys once")
})

test("mergeHome: with no board the pool leads and the pack's quick actions follow", () => {
  const fallback = [row("q1"), row("q2"), row("q3")]
  assert.deepEqual(mergeHome([], [row("pool:a")], [], fallback).map((o) => o.key), ["pool:a", "q1", "q2"])
  assert.deepEqual(mergeHome([row("turn:1")], [], [], fallback).map((o) => o.key), ["turn:1", "q1", "q2"])
  assert.deepEqual(mergeHome([], [], [], []), [])
})

test("intentRows: one transient row per option, in order, keyed by the detail and the value", () => {
  const o = (value: string, label = value) => ({ value, label, insert: `in ${value}`, replace: 0 })
  const rows = intentRows("where", [o("hogwarts"), o("mkan", "the mkan repo")])
  assert.deepEqual(rows.map((r) => r.key), [intentKey("where", "hogwarts"), intentKey("where", "mkan")])
  assert.deepEqual(rows.map((r) => r.label), ["hogwarts", "the mkan repo"])
  assert.ok(rows.every((r) => r.transient && r.formula === null && r.prompt === null && !r.refine))
  assert.deepEqual(intentRows("where", []), [])
  // the same value for another detail is another row
  assert.notEqual(intentKey("where", "kun"), intentKey("page", "kun"))
})
