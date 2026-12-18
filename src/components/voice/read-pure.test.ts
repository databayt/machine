import assert from "node:assert/strict"
import { test } from "node:test"

import { doneLine, nextOpen } from "./read-pure.ts"

const set = (marks: string) => [...marks].map((m) => ({ recorded: m === "x" }))

test("next goes forward to a sentence with no recording, then round to one left behind", () => {
  assert.equal(nextOpen(set("x.x."), 1), 3)
  assert.equal(nextOpen(set("x.xx"), 2), 1)
  assert.equal(nextOpen(set(".xxx"), 0), 0)
  assert.equal(nextOpen(set("xxx"), 0), null)
  assert.equal(nextOpen([], 0), null)
})

test("the count says how many are done", () => {
  assert.equal(doneLine(set("x.x"), false), "2 of 3")
  assert.equal(doneLine(set("x.x"), true), "2 من 3")
})
