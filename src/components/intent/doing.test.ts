import assert from "node:assert/strict"
import test, { beforeEach } from "node:test"

import { doing, droppedDraft, forgetDoing, note, settingChanges } from "./doing-pure.ts"

beforeEach(forgetDoing)

test("each kind of thing done is said, oldest first", () => {
  note("screen", "Issues › Machine", 1)
  note("choice", "model: Opus", 2)
  note("setting", "permission: auto", 3)
  note("action", "/status", 4)
  note("dropped", "write to the school about the", 5)
  assert.deepEqual(doing(6), ["was on Issues › Machine", "chose model: Opus", "changed the setting permission: auto", "used /status", "started and left: write to the school about the"])
})

test("a choice made again replaces the one before, and a repeat is said once", () => {
  note("choice", "model: Opus", 1)
  note("choice", "mode: plan", 2)
  note("choice", "model: Sonnet", 3)
  note("screen", "Sessions", 4)
  note("screen", "Sessions", 5)
  assert.deepEqual(doing(6), ["chose mode: plan", "chose model: Sonnet", "was on Sessions"])
})

test("only the last few, only the fresh ones, one short line each", () => {
  for (let i = 0; i < 40; i++) note("action", `tap ${i}`, i)
  assert.deepEqual([doing(50).length, doing(50).at(-1)], [6, "used tap 39"])
  assert.deepEqual(doing(60 * 60_000), [])
  note("action", `a\n\n${"x".repeat(500)}`, 100)
  assert.ok(doing(101).at(-1)!.length <= 126 && !doing(101).at(-1)!.includes("\n"))
  note("action", "  ", 102)
  assert.equal(doing(103).length, 6)
})

test("a private chat never repeats words that were dropped", () => {
  note("screen", "Support", 1)
  note("dropped", "the parent of the student called", 2)
  assert.deepEqual(doing(3, true), ["was on Support"])
})

test("a saved setting is named; a value that is not a plain word is not repeated", () => {
  assert.deepEqual(settingChanges({ aware: true, brain: "claude", person: "a" }, { aware: false, brain: "claude", person: "some one" }), ["aware: off", "person"])
  assert.deepEqual(settingChanges(null, { aware: false }), [])
})

test("a draft is an attempt only when enough of it was typed and all of it was taken back", () => {
  assert.equal(droppedDraft("write to the school", ""), "write to the school")
  assert.equal(droppedDraft("write to", ""), null)
  assert.equal(droppedDraft("write to the school", "write"), null)
})
