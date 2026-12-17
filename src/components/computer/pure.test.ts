import assert from "node:assert/strict"
import { test } from "node:test"

import { tone, when } from "./pure.ts"

test("only done and failed are coloured", () => {
  assert.deepEqual((["done", "failed", "stopped", "declined", "thinking"] as const).map(tone), ["good", "bad", "muted", "muted", "muted"])
})

test("today shows only the time, another day its date too", () => {
  const now = new Date(2026, 11, 17, 15, 0).getTime()
  assert.ok(!when(new Date(2026, 11, 17, 14, 5).getTime(), now, false).includes(","))
  assert.ok(when(new Date(2026, 11, 15, 14, 5).getTime(), now, false).includes(","))
})
