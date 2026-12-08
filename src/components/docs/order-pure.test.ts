import assert from "node:assert/strict"
import { test } from "node:test"

import { STATIONS } from "./order-pure.ts"

const ARABIC = /[؀-ۿ]/

test("every station follows one pattern: a line, then three points, in both languages", () => {
  assert.equal(STATIONS.length, 7)
  for (const s of STATIONS) {
    assert.equal(s.points.length, 3, s.id)
    for (const x of [s.name, s.note, ...s.points]) assert.ok(x.en.trim() && ARABIC.test(x.ar), `${s.id}: ${x.en}`)
  }
})
