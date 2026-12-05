import assert from "node:assert/strict"
import { test } from "node:test"

import { forget, shared } from "./once.ts"

test("concurrent callers share one run", async () => {
  let runs = 0
  const run = async () => ++runs
  const [a, b] = await Promise.all([shared("t1", 1000, run), shared("t1", 1000, run)])
  assert.equal(a, 1)
  assert.equal(b, 1)
  assert.equal(runs, 1)
})

test("forget drops the entry, rejection is not cached", async () => {
  let runs = 0
  await shared("p:a", 1000, async () => ++runs)
  forget("p:")
  await shared("p:a", 1000, async () => ++runs)
  assert.equal(runs, 2)
  await assert.rejects(shared("bad", 1000, async () => Promise.reject(new Error("x"))))
  await new Promise((r) => setTimeout(r, 0))
  assert.equal(await shared("bad", 1000, async () => 7), 7)
})
