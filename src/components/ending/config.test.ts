// node --test src/components/ending/config.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { countsLabel, filesLine, shortLink } from "./config.ts"

test("files are counted, and more than the named ones end in an ellipsis", () => {
  assert.equal(filesLine(1, "a.ts", false), "1 file: a.ts")
  assert.equal(filesLine(5, "a.ts, b.ts, c.ts", false), "5 files: a.ts, b.ts, c.ts…")
  assert.equal(filesLine(2, "a.ts, b.ts", true), "ملفان: a.ts, b.ts")
})

test("an issue address is shown short", () => {
  assert.equal(shortLink("https://github.com/databayt/kun/issues/12"), "databayt/kun#12")
  assert.equal(shortLink("https://github.com/databayt/kun/releases/tag/v1"), "https://github.com/databayt/kun/releases/tag/v1")
})

test("the counts leave out a side with nothing in it", () => {
  assert.equal(countsLabel(12, 3), "+12 −3")
  assert.equal(countsLabel(4, 0), "+4")
  assert.equal(countsLabel(0, 2), "−2")
  assert.equal(countsLabel(0, 0), "+0")
})
