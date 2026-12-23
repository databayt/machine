// node --test src/components/sales/queue-lanes.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { ROW_LANES, brandsOf, queueLanes, splitLanes } from "./queue-lanes.ts"
import type { LaneRow } from "./types.ts"

const rows = (JSON.parse(readFileSync(new URL("./lanes.fixture.json", import.meta.url), "utf8")) as { lanes: LaneRow[] }).lanes
const ids = (repo: string) => queueLanes(repo, rows).map((l) => l.key)

test("the lane that sends is first, then the ones that wait for a person, then the ones with no list", () => {
  assert.deepEqual(ids("hogwarts").slice(0, 3), ["hogwarts/schools", "hogwarts/sponsors", "hogwarts/funding"])
  assert.deepEqual([...ids("hogwarts").slice(3, 5)].sort(), ["hogwarts/marketers", "hogwarts/ministries"])
  assert.deepEqual([...ids("mkan").slice(0, 3)].sort(), ["mkan/brokers", "mkan/hosts", "mkan/tenants"])
})

test("every lane of every brand is reachable from some repo", () => {
  const all = ["hogwarts", "mkan", "kun"].flatMap(ids).sort()
  assert.deepEqual(all, rows.map((l) => `${l.brand}/${l.id}`).sort())
  assert.deepEqual(brandsOf("kun"), ["databayt", "kun"])
})

test("the row holds a few, a picked one joins it, and none is lost", () => {
  const lanes = queueLanes("hogwarts", rows)
  assert.equal(splitLanes(lanes, null).row.length, ROW_LANES)
  const last = lanes[lanes.length - 1].key
  const s = splitLanes(lanes, last)
  assert.ok(s.row.some((l) => l.key === last))
  assert.equal(s.row.length + s.more.length, lanes.length)
})

test("before the lanes are known they stand in the Docs' order", () => {
  assert.equal(queueLanes("hogwarts", null)[0].key, "hogwarts/schools")
})
