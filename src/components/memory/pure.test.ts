// node --test src/components/memory/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { canAct, hintOf, orderProposals, proposalById, toneOf, waitingCount } from "./pure.ts"
import type { BrainProposal } from "./types.ts"

const p = (id: string, status: string, canDecide: boolean, createdAt: string): BrainProposal => ({
  id, author: "hassan", department: null, slug: id, title: id, type: "project", body: "b", status,
  decidedBy: null, decidedAt: null, reason: null, appliedSha: null, createdAt, canDecide,
})

test("only a pending proposal kun lets this person decide has buttons", () => {
  assert.equal(canAct(p("a", "pending", true, "1")), true)
  assert.equal(canAct(p("a", "pending", false, "1")), false)
  assert.equal(canAct(p("a", "accepted", true, "1")), false)
})

test("the list puts the ones waiting on me first, then other pending, then the rest, newest first", () => {
  const list = [
    p("old-done", "applied", false, "2026-12-03"),
    p("mine-pending", "pending", false, "2026-12-01"),
    p("wait-old", "pending", true, "2026-12-01"),
    p("wait-new", "pending", true, "2026-12-02"),
    p("rejected", "rejected", true, "2026-12-02"),
  ]
  assert.deepEqual(orderProposals(list).map((x) => x.id), ["wait-new", "wait-old", "mine-pending", "old-done", "rejected"])
  assert.equal(waitingCount(list), 2)
  assert.equal(list[0].id, "old-done", "the input is not mutated")
})

test("lookup, tone and hint", () => {
  const list = [p("a", "pending", true, "1")]
  assert.equal(proposalById(list, "a")?.id, "a")
  assert.equal(proposalById(list, "zzz"), null)
  assert.equal(proposalById(list, null), null)
  assert.deepEqual(["pending", "accepted", "applied", "rejected", "later"].map(toneOf), ["wait", "ok", "ok", "no", "none"])
  assert.equal(hintOf("\n**24 SAR a student.** More.\nSecond"), "24 SAR a student. More.")
  assert.equal(hintOf(""), "")
})
