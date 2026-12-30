// node --test src/components/chat/attach.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { REF_HEAD, VIDEO_NOTE, fromPath, rowTitle, splitReferences, withReferences, withVideoNote, type Attachment } from "./attach.ts"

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

test("an agent is told how to watch a video on this computer; the words the readers see stay as typed", () => {
  const text = withReferences("what goes wrong here?", [fromPath("/x/demo.mov"), fromPath("/x/a.png")])
  assert.ok(!text.includes(VIDEO_NOTE))
  assert.equal(withVideoNote(text), `${text}\n${VIDEO_NOTE}`)
  assert.equal(splitReferences(withVideoNote(text))!.rows.length, 2)
})

test("no note for a video on the web, a picture, or a video only named in the words", () => {
  const web: Attachment = { key: "v", kind: "video", title: "v", ref: "https://cdn.example/v.mp4" }
  const text = withReferences("look", [web, fromPath("/x/a.png")])
  assert.equal(withVideoNote(text), text)
  assert.equal(withVideoNote("cut /x/demo.mov"), "cut /x/demo.mov")
})
