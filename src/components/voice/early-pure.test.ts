import assert from "node:assert/strict"
import { test } from "node:test"

import { EARLY_PAUSE_MS, pauseWatch } from "./early-pure.ts"

const RATE = 16000
const tone = (ms: number, db: number) => {
  const peak = 10 ** (db / 20) * Math.SQRT2
  return Float32Array.from({ length: (RATE * ms) / 1000 }, (_, i) => peak * Math.sin(i * 0.2))
}

test("speech, then a pause: offered once the pause is long enough", () => {
  const w = pauseWatch(RATE)
  assert.equal(w.feed(tone(900, -20)), false)
  assert.equal(w.feed(tone(EARLY_PAUSE_MS - 60, -65)), false)
  assert.equal(w.feed(tone(90, -65)), true)
})

test("silence alone is never offered", () => {
  assert.equal(pauseWatch(RATE).feed(tone(3000, -65)), false)
})

test("a pause is offered once, and again only after more speech", () => {
  const w = pauseWatch(RATE)
  w.feed(tone(900, -20))
  assert.equal(w.feed(tone(300, -65)), true)
  w.offered()
  assert.equal(w.feed(tone(600, -65)), false)
  assert.equal(w.feed(tone(300, -20)), false)
  assert.equal(w.feed(tone(300, -65)), true)
})

test("an offer that could not be taken stays open while the pause goes on", () => {
  const w = pauseWatch(RATE)
  w.feed(tone(900, -20))
  assert.equal(w.feed(tone(300, -65)), true)
  assert.equal(w.feed(tone(90, -65)), true)
})

test("the hum of a room is quiet once the room is known", () => {
  const w = pauseWatch(RATE)
  w.feed(tone(300, -45))
  w.feed(tone(900, -20))
  assert.equal(w.feed(tone(300, -45)), true)
})
