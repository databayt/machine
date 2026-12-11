import assert from "node:assert/strict"
import { test } from "node:test"

import { EMPTY, type QueueItem, edit, enqueue, remove, resume, rowText, settle, take } from "./queue-pure.ts"

const item = (id: string, text = id): QueueItem => ({ id, text, source: "typed", dirs: [] })
const line = (...ids: string[]) => ids.reduce((q, id) => enqueue(q, item(id)), EMPTY)

test("enqueue: in order, blank words are not queued", () => {
  assert.deepEqual(line("a", "b").items.map((x) => x.id), ["a", "b"])
  assert.equal(enqueue(EMPTY, item("x", "   ")), EMPTY)
})

test("settle: a good ending sends the oldest, a stop or an error pauses", () => {
  const ok = settle(line("a", "b"), "ok")
  assert.equal(ok.next?.id, "a")
  assert.deepEqual(ok.state.items.map((x) => x.id), ["b"])
  assert.equal(ok.state.paused, false)
  for (const end of ["stopped", "error"] as const) {
    const r = settle(line("a", "b"), end)
    assert.equal(r.next, null)
    assert.equal(r.state.paused, true)
    assert.equal(r.state.items.length, 2)
  }
  assert.deepEqual(settle(EMPTY, "ok"), { state: EMPTY, next: null })
})

test("settle: a paused line stays paused even after a good turn", () => {
  const paused = settle(line("a"), "stopped").state
  const r = settle(paused, "ok")
  assert.equal(r.next, null)
  assert.equal(r.state.paused, true)
})

test("resume: sends the oldest and unpauses", () => {
  const paused = settle(line("a", "b"), "error").state
  const r = resume(paused)
  assert.equal(r.next?.id, "a")
  assert.equal(r.state.paused, false)
  assert.deepEqual(r.state.items.map((x) => x.id), ["b"])
  assert.deepEqual(resume(EMPTY), { state: EMPTY, next: null })
})

test("remove: drops the row, and an empty line is not paused", () => {
  const paused = settle(line("a"), "stopped").state
  assert.deepEqual(remove(paused, "a"), EMPTY)
  assert.equal(remove(line("a", "b"), "zz").items.length, 2)
})

test("take: the row leaves, the others stay", () => {
  const r = take(line("a", "b", "c"), "b")
  assert.equal(r.item?.id, "b")
  assert.deepEqual(r.state.items.map((x) => x.id), ["a", "c"])
  assert.equal(take(line("a"), "nope").item, null)
})

test("edit: the row's words return to the box and the box's draft takes its place", () => {
  const r = edit(line("a", "b", "c"), "b", "my draft", "n1")
  assert.equal(r.text, "b")
  assert.deepEqual(r.state.items.map((x) => x.text), ["a", "my draft", "c"])
  const none = edit(line("a", "b"), "b", "   ", "n2")
  assert.equal(none.text, "b")
  assert.deepEqual(none.state.items.map((x) => x.id), ["a"])
  assert.equal(edit(line("a"), "zz", "x", "n3").text, null)
  // the same words in the box are not queued twice
  assert.deepEqual(edit(line("a"), "a", "a", "n4").state.items, [])
})

test("rowText: one line", () => {
  assert.equal(rowText("  one\n two   three "), "one two three")
})
