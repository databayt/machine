// node --test src/components/sales/lanes-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { laneOf, progressAgo } from "./lanes-pure.ts"
import type { LaneRow } from "./types.ts"

const row = (brand: string, id: string, o: Partial<LaneRow> = {}): LaneRow => ({ brand, id, state: "active", sender: "sales@databayt.org", listState: "ready", next: "send", dailyCap: 3, idleDays: null, progress: null, stalled: false, control: null, ...o })

test("a lane is its brand and its id", () => {
  const rows = [row("hogwarts", "universities"), row("kun", "universities", { state: "waiting-for-list" })]
  assert.equal(laneOf(rows, "kun", "universities")?.state, "waiting-for-list")
  assert.equal(laneOf(rows, "mkan", "universities"), null)
  assert.equal(laneOf(null, "kun", "universities"), null)
})

test("no record reads as nothing, not as zero days", () => {
  assert.equal(progressAgo(row("a", "b"), false), null)
  assert.equal(progressAgo(row("a", "b", { idleDays: 0 }), false), "today")
  assert.equal(progressAgo(row("a", "b", { idleDays: 8 }), true), "منذ 8 أيام")
})
