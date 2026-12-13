// node --test src/components/voice/insert-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { insertAt, replaceIfUnchanged } from "./insert-pure.ts"

test("insert into an empty box has no leading space", () => {
  const r = insertAt("", 0, 0, "  hello ")
  assert.deepEqual(r, { text: "hello", caret: 5, range: [0, 5] })
})

test("insert at the end joins with one space", () => {
  const r = insertAt("fix the", 7, 7, "login bug")
  assert.equal(r.text, "fix the login bug")
  assert.equal(r.caret, r.text.length)
})

test("insert in the middle spaces both seams once", () => {
  const r = insertAt("fix bug", 3, 3, "the login")
  assert.equal(r.text, "fix the login bug")
  assert.equal(r.text.slice(...r.range), "the login")
  assert.equal(r.caret, 13)
})

test("existing whitespace is not doubled; a closing mark gets no space", () => {
  assert.equal(insertAt("a ", 2, 2, "b").text, "a b")
  assert.equal(insertAt("a", 1, 1, "b").text, "a b")
  assert.equal(insertAt("done.", 4, 4, "now").text, "done now.")
  assert.equal(insertAt("x\nz", 1, 1, "y").text, "x y\nz")
})

test("a selection is replaced; out-of-range offsets clamp", () => {
  assert.equal(insertAt("one two three", 4, 7, "2").text, "one 2 three")
  assert.equal(insertAt("abc", 99, 120, "d").text, "abc d")
})

test("empty piece changes nothing", () => {
  assert.deepEqual(insertAt("abc", 1, 1, "  "), { text: "abc", caret: 1, range: [1, 1] })
})

test("replaceIfUnchanged swaps the untouched range", () => {
  const ins = insertAt("fix bug", 3, 3, "the logn")
  const r = replaceIfUnchanged(ins.text, ins.range, "the logn", "the login", ins.caret)
  assert.ok(r)
  assert.equal(r.text, "fix the login bug")
  assert.equal(r.caret, ins.caret + 1)
  assert.equal(r.text.slice(...r.range), "the login")
})

test("replaceIfUnchanged refuses an edited or moved range", () => {
  const ins = insertAt("", 0, 0, "hello wrld")
  assert.equal(replaceIfUnchanged("hello wrld!", [0, 9], "hello wrld", "hello world"), null)
  assert.equal(replaceIfUnchanged("xx" + ins.text, ins.range, "hello wrld", "hello world"), null)
  assert.equal(replaceIfUnchanged(ins.text, ins.range, "hello wrld", "hello wrld"), null)
  assert.equal(replaceIfUnchanged(ins.text, ins.range, "hello wrld", "  "), null)
})

test("replaceIfUnchanged keeps a caret before the range", () => {
  const r = replaceIfUnchanged("ab cd", [3, 5], "cd", "cdef", 1)
  assert.equal(r?.caret, 1)
})
