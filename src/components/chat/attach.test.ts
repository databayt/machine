// node --test src/components/chat/attach.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { REF_HEAD, rowTitle, splitReferences, withReferences, type Attachment } from "./attach.ts"

const A = (title: string, ref: string): Attachment => ({ key: ref, kind: "file", title, ref })

test("withReferences keeps its exact shape", () => {
  assert.equal(withReferences("hello", []), "hello")
  assert.equal(withReferences("hello", [A("a.png", "/x/a.png")]), "hello\n\nمراجع / References:\n- a.png — /x/a.png")
  assert.equal(REF_HEAD, "مراجع / References:")
})

test("splitReferences is the exact inverse of withReferences", () => {
  const text = withReferences("fix the login page\nand the footer", [A("a.png", "/x/a.png"), A("Chat — A", "WhatsApp chat #3")])
  const s = splitReferences(text)!
  assert.equal(s.body, "fix the login page\nand the footer")
  assert.equal(s.body + s.block, text)
  assert.deepEqual(s.rows, ["- a.png — /x/a.png", "- Chat — A — WhatsApp chat #3"])
  assert.deepEqual(s.rows.map(rowTitle), ["a.png", "Chat"])
})

test("no references, or nothing but references, gives null", () => {
  assert.equal(splitReferences("plain words"), null)
  assert.equal(splitReferences(""), null)
  assert.equal(splitReferences(withReferences("", [A("a", "/a")])), null)
  assert.equal(splitReferences(withReferences("   ", [A("a", "/a")])), null)
  assert.equal(splitReferences("words\n\nمراجع / References:\n"), null)
})
