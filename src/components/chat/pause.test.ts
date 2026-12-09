import assert from "node:assert/strict"
import { test } from "node:test"

import { atBoundary, nextWord, noteKey, pauseFor, shortPauseFor } from "./pause-pure.ts"

test("pauseFor: empty is 350, twice the median, clamped to 250-700", () => {
  assert.equal(pauseFor([]), 350)
  assert.equal(pauseFor([200, 200, 200]), 400)
  assert.equal(pauseFor([50, 60, 70]), 250)
  assert.equal(pauseFor([900, 1000]), 700)
  // The median ignores one slow outlier; an even count averages the middle two.
  assert.equal(pauseFor([100, 100, 100, 1500]), 250)
  assert.equal(pauseFor([100, 200, 300, 400]), 500)
})

test("shortPauseFor: 0.6 of the long pause, never under 150", () => {
  assert.equal(shortPauseFor([]), 210)
  assert.equal(shortPauseFor([200, 200]), 240)
  assert.equal(shortPauseFor([10, 10]), 150)
})

test("noteKey: keeps the last 8 gaps, skips the first key and breaks", () => {
  assert.deepEqual(noteKey([], 1000, null), [])
  assert.deepEqual(noteKey([], 1120, 1000), [120])
  assert.deepEqual(noteKey([], 9000, 1000), [])
  let g: number[] = []
  for (let i = 1; i <= 12; i++) g = noteKey(g, i * 100, (i - 1) * 100 || null)
  assert.equal(g.length, 8)
})

test("atBoundary: whitespace, punctuation or a known last word, in English and Arabic", () => {
  const known = new Set(["hogwarts", "مدرسة"])
  const isKnown = (w: string) => known.has(w.toLowerCase())
  assert.equal(atBoundary(""), false)
  assert.equal(atBoundary("add a but"), false)
  assert.equal(atBoundary("add a button "), true)
  assert.equal(atBoundary("add a button."), true)
  assert.equal(atBoundary("fix hogwarts", isKnown), true)
  assert.equal(atBoundary("fix hogwar", isKnown), false)
  assert.equal(atBoundary("أضف زر"), false)
  assert.equal(atBoundary("أضف زر "), true)
  assert.equal(atBoundary("هل تعمل؟"), true)
  assert.equal(atBoundary("أضف، "), true)
  assert.equal(atBoundary("افتح مدرسة", isKnown), true)
  assert.equal(atBoundary("افتح مدر", isKnown), false)
})

test("nextWord: the next word with its leading space", () => {
  assert.equal(nextWord(" a button for it"), " a")
  assert.equal(nextWord("ton and more"), "ton")
  assert.equal(nextWord("  زر جديد"), "  زر")
  assert.equal(nextWord(" "), " ")
  assert.equal(nextWord(""), "")
})
