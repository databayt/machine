import assert from "node:assert/strict"
import { test } from "node:test"

import { levelShort, levelWords, needsAttention, readyWords } from "./level.ts"

const gate = (level: "green" | "orange" | "red" | "unknown", core: string[] = [], extra: string[] = []) => ({
  level,
  coreFailing: core,
  extraFailing: extra,
})

test("each level has its words, in both languages, with the right count", () => {
  assert.equal(levelWords(gate("green"), false), "Ready to contribute")
  assert.equal(levelWords(gate("orange", [], ["a", "b", "c"]), false), "Can contribute — 3 extras missing")
  assert.equal(levelWords(gate("orange", [], ["a"]), false), "Can contribute — 1 extra missing")
  assert.equal(levelWords(gate("red", ["x", "y"], ["a"]), false), "Contribution blocked — 2 core steps missing")
  assert.equal(levelWords(gate("red", ["x"]), false), "Contribution blocked — 1 core step missing")
  assert.equal(levelWords(gate("unknown"), false), "Checking…")
  assert.match(levelWords(gate("red", ["x", "y"]), true), /2/)
  assert.equal(levelWords(gate("green"), true), "جاهز للمساهمة")
})

test("only orange and red ask for attention", () => {
  assert.deepEqual((["green", "orange", "red", "unknown"] as const).map(needsAttention), [false, true, true, false])
})

test("the bell says only the count", () => {
  assert.equal(levelShort(gate("green"), false), "Ready")
  assert.equal(levelShort(gate("orange", [], ["a", "b"]), false), "2 extras missing")
  assert.equal(levelShort(gate("orange", [], ["a"]), false), "1 extra missing")
  assert.equal(levelShort(gate("red", ["x", "y", "z"]), false), "3 core steps missing")
  assert.equal(levelShort(gate("red", ["x"]), false), "1 core step missing")
  assert.equal(levelShort(gate("unknown"), false), "Checking…")
  assert.match(levelShort(gate("orange", [], ["a", "b", "c"]), true), /3/)
  for (const l of ["green", "orange", "red", "unknown"] as const) {
    for (const ar of [false, true]) assert.doesNotMatch(levelShort(gate(l, ["x"], ["a"]), ar), /[·—]|Can contribute/)
  }
})

test("the sentence beside the percent names the steps nobody checked", () => {
  assert.equal(readyWords(0, 0, false), "This computer is ready")
  assert.equal(readyWords(1, 0, false), "1 step still needs work")
  assert.equal(readyWords(9, 15, false), "9 steps still need work · 15 not checked yet")
  assert.equal(readyWords(0, 15, false), "15 steps are not checked yet")
  assert.equal(readyWords(0, 0, true), "هذا الجهاز جاهز")
  assert.match(readyWords(9, 15, true), /9.*15/)
  assert.doesNotMatch(readyWords(0, 15, true), /جاهز/)
})
