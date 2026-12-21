import assert from "node:assert/strict"
import { test } from "node:test"

import { canDecide, canRemove, canSend, dirOf, funnelTarget, listOf, openerById, openerTarget, openersByLane, targetKey, waitingFor } from "./words-pure.ts"
import type { Opener, Suggestion } from "./types.ts"

const sug = (o: Partial<Suggestion> & { target: Suggestion["target"] }): Suggestion =>
  ({ id: "1", before: "a", body: "b", note: null, by: "ali", at: "2026-12-21T10:00:00Z", state: "waiting", decidedBy: null, decidedAt: null, reason: null, ...o }) as Suggestion
const op = (o: Partial<Opener>): Opener => ({ brand: "hogwarts", lane: "schools", id: "x", lang: "ar", channel: "email", angle: null, active: null, text: "t", ...o }) as Opener

test("a list comes bare or under its key; anything else is empty", () => {
  assert.deepEqual(listOf<number>([1, 2], "items"), [1, 2])
  assert.deepEqual(listOf<number>({ items: [3] }, "items"), [3])
  assert.deepEqual(listOf<number>({ other: [3] }, "items"), [])
  assert.deepEqual(listOf<number>(null, "items"), [])
})
test("a target is told from another by kind, brand and path", () => {
  assert.equal(targetKey(openerTarget("email-ar@4")), "opener:email-ar@4")
  assert.notEqual(targetKey(funnelTarget("hogwarts", "a.ar")), targetKey(funnelTarget("mkan", "a.ar")))
})
test("waiting suggestions: funnel ones follow the brand, openers all show, decided ones never", () => {
  const all = [
    sug({ id: "1", target: openerTarget("o1") }),
    sug({ id: "2", target: funnelTarget("hogwarts", "s.ar") }),
    sug({ id: "3", target: funnelTarget("mkan", "s.ar") }),
    sug({ id: "4", target: openerTarget("o2"), state: "accepted" }),
  ]
  assert.deepEqual(waitingFor(all, "opener", "mkan").map((s) => s.id), ["1"])
  assert.deepEqual(waitingFor(all, "funnel", "mkan").map((s) => s.id), ["3"])
})
test("who may take back and who may decide", () => {
  const w = { by: "ali", state: "waiting" as const }
  assert.equal(canRemove(w, "ali", false), true)
  assert.equal(canRemove(w, "omar", false), false)
  assert.equal(canRemove(w, "omar", true), true)
  assert.equal(canRemove({ by: "ali", state: "accepted" }, "ali", true), false)
  assert.equal(canDecide({ teammate: false }), true)
  assert.equal(canDecide({ teammate: true }), false)
  assert.equal(canDecide(null), false)
})
test("a suggestion needs a changed text of 1 to 4000 characters", () => {
  assert.equal(canSend("old", "new"), true)
  assert.equal(canSend("old", " old "), false)
  assert.equal(canSend("old", "   "), false)
  assert.equal(canSend("old", "x".repeat(4001)), false)
  assert.equal(canSend("old", "bad\u0000text"), false)
  assert.equal(canSend("old", "two\nlines"), true)
})
test("openers group by lane with the active first; direction follows the language", () => {
  const g = openersByLane([op({ id: "a", lane: "schools" }), op({ id: "b", lane: "hosts" }), op({ id: "c", lane: "schools", active: true })])
  assert.deepEqual(g.map(([l, xs]) => [l, xs.map((x) => x.id)]), [["schools", ["c", "a"]], ["hosts", ["b"]]])
  assert.equal(dirOf("ar"), "rtl")
  assert.equal(dirOf("en"), "ltr")
  assert.equal(openerById([op({ id: "a" })], "a")?.id, "a")
  assert.equal(openerById(null, "a"), null)
})
