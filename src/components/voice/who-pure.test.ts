// node --test src/components/voice/who-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { WORDS, hasSomething, learnedLine } from "./who-pure.ts"

const base = { on: true, learned: false, pieces: 0, needed: 8, dictate: 0 }

test("the line says how far learning has come", () => {
  assert.equal(learnedLine(base, false), "Nothing learned yet.")
  assert.equal(learnedLine({ ...base, pieces: 3 }, false), "Learning: 3 of 8 samples.")
  assert.equal(learnedLine({ ...base, pieces: 3 }, true), "جارٍ التعلّم: 3 من 8 عيّنات.")
  assert.equal(learnedLine({ ...base, learned: true, pieces: 9 }, false), "Your voice is learned.")
  assert.match(learnedLine({ ...base, pieces: 3, dictate: 1 }, false), /hold Space and dictate/)
  assert.equal(learnedLine({ ...base, on: false }, false), "Off. Nothing is being learned.")
})

test("there is something to forget only when a voice or a sample is kept", () => {
  assert.equal(hasSomething(base), false)
  assert.equal(hasSomething({ ...base, pieces: 1 }), true)
  assert.equal(hasSomething({ ...base, learned: true }), true)
})

test("nothing promises that Kun listens only to you", () => {
  const all = JSON.stringify(WORDS).toLowerCase()
  assert.ok(!all.includes("only to you") && !all.includes("ignore"))
})
