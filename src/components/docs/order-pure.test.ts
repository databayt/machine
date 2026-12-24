import assert from "node:assert/strict"
import { test } from "node:test"

import { ORDER_CHAIN, STATIONS } from "./order-pure.ts"

const ARABIC = /[؀-ۿ]/

test("every station follows one pattern: a line, then three points, in both languages", () => {
  assert.equal(STATIONS.length, 7)
  for (const s of STATIONS) {
    assert.equal(s.points.length, 3, s.id)
    for (const x of [s.name, s.note, ...s.points]) assert.ok(x.en.trim() && ARABIC.test(x.ar), `${s.id}: ${x.en}`)
  }
})

test("each card opens its station's page, and the way back runs from the ledger to the gate", () => {
  assert.deepEqual(STATIONS.map((s) => s.page), ["doors", "gate", "prompt", "gabriel", "department", "steps", "ledger"].map((s) => `order-${s}`))
  assert.deepEqual([STATIONS[ORDER_CHAIN.feedback.from].id, STATIONS[ORDER_CHAIN.feedback.to].id], ["ledger", "gate"])
})
