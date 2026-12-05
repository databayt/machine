// node --test src/components/voice/live-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { draftOf, secondsOf, tailSamples } from "./live-pure.ts"

const f = (...n: number[]) => Float32Array.from(n)

test("tailSamples takes the end across chunk boundaries", () => {
  const out = tailSamples([f(1, 2, 3), f(4, 5), f(6, 7, 8)], 4, 2) // 8 samples
  assert.deepEqual([...out], [1, 2, 3, 4, 5, 6, 7, 8])
  assert.deepEqual([...tailSamples([f(1, 2, 3), f(4, 5), f(6, 7, 8)], 2, 2)], [5, 6, 7, 8])
  assert.deepEqual([...tailSamples([f(1, 2, 3), f(4, 5)], 1, 3)], [3, 4, 5])
})

test("tailSamples of nothing is empty", () => {
  assert.equal(tailSamples([], 16000, 20).length, 0)
  assert.equal(tailSamples([f(1)], 16000, 0).length, 0)
})

test("secondsOf and draftOf", () => {
  assert.equal(secondsOf([f(1, 2), f(3, 4)], 2), 2)
  assert.equal(draftOf("  hello "), "hello")
  assert.equal(draftOf("   "), null)
  assert.equal(draftOf(null), null)
})
