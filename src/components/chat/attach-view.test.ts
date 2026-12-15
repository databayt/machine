// node --test src/components/chat/attach-view.test.ts
import assert from "node:assert/strict"
import test from "node:test"

import { fromPath, fromLink, withReferences } from "./attach.ts"
import { fileType, sentAttachments, tileSource } from "./attach-view-pure.ts"

test("a local png is a tile; a heic picture and a pdf are cards", () => {
  assert.deepEqual(tileSource(fromPath("/a/photo.PNG")), { path: "/a/photo.PNG" })
  assert.equal(tileSource(fromPath("/a/photo.heic")), null)
  assert.equal(tileSource(fromPath("/a/report.pdf")), null)
  assert.equal(tileSource(fromLink("example.com/x")!), null)
})

test("a card says what the file is", () => {
  assert.deepEqual(fileType("/a/report.pdf"), { label: "PDF", tone: "red" })
  assert.deepEqual(fileType("/a/table.csv"), { label: "Spreadsheet", tone: "green" })
  assert.deepEqual(fileType("/a.b/noext"), { label: "File", tone: "gray" })
})

test("a sent message is its words and its attachments, never the references block", () => {
  const items = [fromPath("/Users/a/Downloads/photo 1.jpg"), fromPath("/a/report.pdf"), fromLink("example.com/x")!]
  const sent = sentAttachments(withReferences("how is this", items))!
  assert.equal(sent.body, "how is this")
  assert.deepEqual(sent.items.map((a) => [a.kind, a.ref, a.title]), items.map((a) => [a.kind, a.ref, a.title]))
  assert.deepEqual(tileSource(sent.items[0]), { path: "/Users/a/Downloads/photo 1.jpg" })
  // Only pictures, nothing typed: there is no bubble.
  assert.equal(sentAttachments(withReferences("", [fromPath("/a/b.png")]))!.body, "")
  // No block, or a block with no rows, is just text.
  assert.equal(sentAttachments("how is this"), null)
  assert.equal(sentAttachments("a\n\nمراجع / References:\nnothing"), null)
})
