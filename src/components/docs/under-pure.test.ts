// node --test src/components/docs/under-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { under } from "./under-pure.ts"

const pages = [
  { id: "a" },
  { id: "w" },
  { id: "w-one", parent: "w" },
  { id: "w-folder", parent: "w" },
  { id: "w-deep", parent: "w-folder" },
  { id: "b", parent: "a" },
]

test("under: everything below a folder, its own children as top pages, the list untouched", () => {
  assert.deepEqual(under("w", pages), [{ id: "w-one", parent: undefined }, { id: "w-folder", parent: undefined }, { id: "w-deep", parent: "w-folder" }])
  assert.equal(pages[2].parent, "w")
  assert.deepEqual(under("nope", pages), [])
})
