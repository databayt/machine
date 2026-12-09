// node --test src/components/front/warm.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { WARM_EVERY_MS, makeWarmer } from "./warm.ts"

test("warm: the first call goes, later ones inside 30 s do not, and one after the window does", () => {
  let t = 5000, n = 0
  const go = makeWarmer(async () => (n++, true), () => t)
  go()
  go()
  t += WARM_EVERY_MS - 1
  go()
  assert.equal(n, 1)
  t += 1
  go()
  assert.equal(n, 2)
})

test("warm: a rejecting warm-up never throws and still counts as asked", async () => {
  let n = 0
  const go = makeWarmer(() => (n++, Promise.reject(new Error("x"))), () => 1)
  assert.doesNotThrow(go)
  go()
  await new Promise((r) => setImmediate(r))
  assert.equal(n, 1)
})
