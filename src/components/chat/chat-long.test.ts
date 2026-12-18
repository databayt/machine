// Run: node --test src/components/chat/chat-long.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { GOAL_MAX, chatLong, clearChatLong, goalStop, holdGoal, onChatLong, setChatLong } from "./chat-long.ts"
import { chatPay, clearChatPay, onChatPay, setChatPay } from "./chat-pay.ts"

test("a client record is never a goal, whatever else is right", () => {
  assert.equal(goalStop("call them", "kun", true), "private")
  assert.equal(goalStop("", null, true), "private")
})

test("a goal needs a repo, words, and a length that is never cut", () => {
  assert.equal(goalStop("write the tests", null, false), "repo")
  assert.equal(goalStop("  ", "kun", false), "empty")
  assert.equal(goalStop("x".repeat(GOAL_MAX + 1), "kun", false), "long")
  assert.equal(goalStop("x".repeat(GOAL_MAX), "kun", false), null)
})

test("another choice or another chat drops what was held", () => {
  holdGoal({ goal: "g", repo: "kun", dept: "tech", left: false })
  assert.ok(chatLong().on && chatLong().held)
  setChatLong(true)
  assert.equal(chatLong().held, null)
  holdGoal({ goal: "g", repo: "kun", dept: "tech", left: false })
  clearChatLong()
  assert.deepEqual(chatLong(), { on: false, held: null })
})

test("a listener hears each change once, and none after it leaves", () => {
  let n = 0
  const offs = [onChatPay(() => n++), onChatLong(() => n++)]
  setChatPay("free")
  setChatPay("free")
  setChatLong(true)
  assert.equal(n, 2)
  assert.equal(chatPay(), "free")
  offs.forEach((f) => f())
  clearChatPay()
  clearChatLong()
  assert.equal(n, 2)
})
