// node --test src/components/chat/attach.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { REF_HEAD, VIDEO_NOTE, fromPath, rowTitle, splitReferences, withReferences, type Attachment } from "./attach.ts"
import { sentAttachments } from "./attach-view-pure.ts"
import { readable, restoreCrm } from "./private-pure.ts"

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

test("a video on this computer comes with how to watch it, and the note is never a row", () => {
  const text = withReferences("what goes wrong here?", [fromPath("/x/demo.mov"), fromPath("/x/a.png")])
  assert.ok(text.endsWith(`- a.png — /x/a.png\n${VIDEO_NOTE}`))
  const s = splitReferences(text)!
  assert.equal(s.body + s.block, text)
  assert.equal(s.rows.length, 2)
  assert.deepEqual(sentAttachments(text)!.items.map((i) => [i.kind, i.ref]), [["video", "/x/demo.mov"], ["image", "/x/a.png"]])
})

test("a video on the web, a picture or a file adds no note", () => {
  const web: Attachment = { key: "v", kind: "video", title: "v", ref: "https://cdn.example/v.mp4" }
  assert.ok(!withReferences("look", [web, fromPath("/x/a.png"), fromPath("/x/a.pdf")]).includes(VIDEO_NOTE))
})

test("the note stays when a CRM record is taken out for the readers and put back", () => {
  const crm: Attachment = { key: "c", kind: "crm", title: "School", ref: "CRM record 12 (hogwarts sales)" }
  const text = withReferences("compare", [crm, fromPath("/x/demo.mov")])
  const r = readable(text)
  assert.ok(!r.text.includes("CRM record") && r.text.includes(VIDEO_NOTE))
  const back = restoreCrm(r.text, r.rows)
  assert.ok(back.includes(VIDEO_NOTE))
  assert.equal(splitReferences(back)!.rows.length, 2)
})
