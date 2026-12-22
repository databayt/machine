import assert from "node:assert/strict"
import test from "node:test"

import type { Message } from "./message.ts"
import { PRESS_WAIT_MS, isDone, isOver, outcomeOf, stepsOf } from "./rehearsal-pure.ts"

const turn = (role: "user" | "assistant", over: Partial<Message> = {}): Message => ({ role, text: "x", tools: [], live: null, ...over })

test("only rows with words are sent", () => {
  assert.deepEqual(stepsOf([{ text: "hey" }, { text: " " }, null, 3, { dept: "tech" }]), [{ text: "hey" }])
  assert.deepEqual(stepsOf({ text: "hey" }), [])
})

test("a step is over when its answer stands and nothing runs", () => {
  assert.equal(isOver([], 0, false), false)
  assert.equal(isOver([turn("user"), turn("assistant", { streaming: true })], 0, true), false)
  assert.equal(isOver([turn("user"), turn("assistant")], 0, false), true)
  assert.equal(isOver([turn("user"), turn("assistant")], 2, false), false)
})

test("the log says how it ran, and an error or a cut run is not ok", () => {
  const good = outcomeOf({ text: "hey" }, [turn("user"), turn("assistant", { text: "Hi" })], 0, { first: 900, all: 1000, cut: false })
  assert.deepEqual([good.ok, good.reply, good.firstMs], [true, "Hi", 900])
  assert.equal(outcomeOf({ text: "hey" }, [turn("assistant", { error: "no" })], 0, { first: null, all: 1, cut: false }).ok, false)
  assert.equal(outcomeOf({ text: "hey" }, [turn("assistant")], 0, { first: null, all: 1, cut: true }).ok, false)
})

test("a step waits for its buttons, but not for ever, and a button that never came is not ok", () => {
  assert.equal(isDone(false, 0, 99_999), false)
  assert.equal(isDone(true, 0, 800), true)
  assert.equal(isDone(true, 1, 800), false)
  assert.equal(isDone(true, 1, PRESS_WAIT_MS + 1), true)
  assert.equal(outcomeOf({ text: "hey", press: ["Undo"] }, [turn("assistant")], 0, { first: 1, all: 1, cut: false, missed: ["Undo"] }).ok, false)
})
