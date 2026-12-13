// node --test src/components/chat/attach-view.test.ts
import assert from "node:assert/strict"
import test from "node:test"

import { fromPath, fromLink } from "./attach.ts"
import { fileType, tileSource } from "./attach-view-pure.ts"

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
