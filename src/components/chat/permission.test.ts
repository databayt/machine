import assert from "node:assert/strict"
import { test } from "node:test"

import { type Mode, modeLine, nextMode, opensWithSlash } from "./permission-pure.ts"

test("shift+tab goes round the five modes, and a read-only profile never lands on bypass", () => {
  const round = (bypass: boolean) => {
    const seen: Mode[] = ["manual"]
    for (let i = 0; i < 6; i++) seen.push(nextMode(seen.at(-1)!, bypass))
    return seen
  }
  assert.deepEqual(round(true), ["manual", "acceptedits", "plan", "auto", "bypass", "manual", "acceptedits"])
  assert.ok(!round(false).includes("bypass"))
  assert.equal(nextMode("bypass", false), "manual")
  assert.match(modeLine("plan", true), /^خطة/)
})

test("a skill opens with a slash; a path and a sentence do not", () => {
  for (const yes of ["/qa admission", "/behalf", " /figma:figma-use x", "/compact\nkeep the plan"]) assert.ok(opensWithSlash(yes), yes)
  for (const no of ["/Users/me/a.png is wrong", "run /qa", "/ hi", "/1", "//x", ""]) assert.ok(!opensWithSlash(no), no)
})
