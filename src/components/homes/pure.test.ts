import { test } from "node:test"
import assert from "node:assert/strict"

import { clock, homesViewOfSource, picturesOf, refreshMs } from "./pure.ts"

test("the three sources have a view; any other has none", () => {
  assert.deepEqual(["mkan-homes", "mkan-posts", "mkan-jobs"].map(homesViewOfSource), ["homes", "posts", "jobs"])
  for (const s of ["mkan-funnel", "toString", "team-jobs", null]) assert.equal(homesViewOfSource(s), null)
})

test("a time reads as hours and minutes; anything else as nothing", () => {
  assert.match(clock("2026-12-23T06:32:17.866Z"), /^\d\d:\d\d$/)
  assert.equal(clock("soon"), "")
  assert.equal(clock(null), "")
})

test("live pictures come first, else the local board", () => {
  assert.deepEqual(picturesOf({ urls: ["a"], board: "/b.jpg" }), { urls: ["a"], board: null })
  assert.deepEqual(picturesOf({ urls: [], board: "/b.jpg" }), { urls: [], board: "/b.jpg" })
})

test("the list is read again only while something is happening", () => {
  assert.deepEqual([refreshMs(true, false), refreshMs(false, true), refreshMs(false, false)], [15_000, 15_000, null])
})
