import assert from "node:assert/strict"
import { test } from "node:test"

import { onReturn } from "./note-pure.ts"

const at = (text: string) => onReturn(text, text.length, text.length)

test("a dash line starts the next with a dash", () => {
  assert.deepEqual(at("- العرض الفني."), { from: 14, to: 14, insert: "\n- " })
})

test("a numbered line counts on", () => {
  assert.equal(at("a\n2) b")?.insert, "\n3) ")
})

test("return on an empty mark takes it away", () => {
  assert.deepEqual(at("a\n- "), { from: 2, to: 4, insert: "" })
})

test("plain words, a selection and a link are left alone", () => {
  assert.equal(at("hello"), null)
  assert.equal(onReturn("- a", 0, 3), null)
  assert.equal(at("-5 degrees"), null)
})
