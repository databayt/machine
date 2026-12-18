// node --test src/components/gear/failed.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { failureOf, nodeMajor } from "./failed.ts"

const CRASH = "the check failed: SyntaxError: The requested module 'node:fs' does not provide an export named 'globSync' (Node.js v20.20.2)"

test("a crash on an old Node names the version and what to install", () => {
  const f = failureOf(CRASH)
  assert.match(f.title.en, /Node\.js 20 .*too old/)
  assert.match(f.hint!.en, /Node\.js 24/)
  assert.equal(f.detail, CRASH)
})

test("a crash on a current Node is not blamed on Node", () => {
  assert.equal(nodeMajor("x (Node.js v24.1.0)"), 24)
  assert.equal(failureOf("the check failed: TypeError: x (Node.js v24.1.0)").title.en, "This menu could not load.")
})

test("the other known reasons have their own sentence, and both languages", () => {
  const titles = ["node was not found on this computer", "script not found: /k/station.mjs", "the check timed out after 5 s", "anything else"].map((r) => failureOf(r).title)
  assert.equal(new Set(titles.map((t) => t.en)).size, 4)
  assert.equal(new Set(titles.map((t) => t.ar)).size, 4)
})
