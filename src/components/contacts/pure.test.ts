// node --test src/components/contacts/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { splitAddresses } from "../mail/pure.ts"
import { alreadyListed, errorCode, errorText, replaceToken, stepIndex, tokenAt } from "./pure.ts"

test("tokenAt finds the address the caret is in or just after", () => {
  const line = "ada@x.example, gra"
  assert.deepEqual(tokenAt(line, line.length), { start: 15, end: 18, text: "gra" })
  assert.equal(tokenAt(line, 3).text, "ada@x.example")
  assert.equal(tokenAt(line, 0).text, "ada@x.example")
  // Right after the separator the token is empty, and sits at the caret.
  assert.deepEqual(tokenAt(line, 14), { start: 14, end: 14, text: "" })
  assert.deepEqual(tokenAt("", 0), { start: 0, end: 0, text: "" })
  // A caret past the end is the end.
  assert.equal(tokenAt("abc", 99).text, "abc")
})

test("tokenAt cuts at the same separators splitAddresses does, Arabic ones too", () => {
  for (const sep of [",", ";", " ", "،", "؛", "\t"]) {
    const line = `a@x.example${sep}بها`
    assert.equal(tokenAt(line, line.length).text, "بها", JSON.stringify(sep))
    assert.equal(splitAddresses(line).length, 2)
  }
})

test("replaceToken swaps the token for a bare address and keeps what follows", () => {
  const a = replaceToken("ada@x.example, gra", 18, "grace@navy.example")
  assert.equal(a.line, "ada@x.example, grace@navy.example, ")
  assert.equal(a.caret, a.line.length)
  // In the middle: the rest of the line stays, no comma is added.
  const b = replaceToken("gra, ada@x.example", 2, "grace@navy.example")
  assert.equal(b.line, "grace@navy.example, ada@x.example")
  assert.equal(b.caret, "grace@navy.example".length)
  // Whatever it makes, splitAddresses reads back exactly the addresses.
  assert.deepEqual(splitAddresses(a.line), ["ada@x.example", "grace@navy.example"])
  assert.deepEqual(splitAddresses(b.line), ["grace@navy.example", "ada@x.example"])
  // An empty line.
  assert.deepEqual(replaceToken("", 0, "a@b.example"), { line: "a@b.example, ", caret: 13 })
})

test("alreadyListed ignores case", () => {
  assert.equal(alreadyListed("Ada@X.example, b@y.example", "ada@x.example"), true)
  assert.equal(alreadyListed("ada@x.example", "ada@x.example.org"), false)
})

test("stepIndex wraps and starts from the ends", () => {
  assert.equal(stepIndex(-1, 3, 1), 0)
  assert.equal(stepIndex(-1, 3, -1), 2)
  assert.equal(stepIndex(2, 3, 1), 0)
  assert.equal(stepIndex(0, 3, -1), 2)
  assert.equal(stepIndex(0, 0, 1), -1)
})

test("errors are stable codes with words in both languages", () => {
  assert.equal(errorCode("forbidden"), "forbidden")
  assert.equal(errorCode(new Error("invalid")), "invalid")
  assert.equal(errorCode("surprise"), "failed")
  assert.equal(errorCode(undefined), "failed")
  const t = errorText("not_connected")
  assert.ok(t.en.length > 0 && t.ar.length > 0)
  assert.equal(errorText("nope"), errorText("failed"))
})
