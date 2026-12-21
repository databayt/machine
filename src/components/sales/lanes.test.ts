// node --test src/components/sales/lanes.test.ts
// The bundled lanes (lanes.fixture.json) are a copy of kun's departments/sales/lanes.json. This compares them when a kun checkout is here
// (KUN_DIR, else ~/kun) and skips when there is none, as a teammate's computer has none.
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"

import { QUEUE_BRANDS } from "../docs/stations/department/sales-outreach-queue.ts"

const here = new URL("./lanes.fixture.json", import.meta.url)
const ours = JSON.parse(readFileSync(here, "utf8")) as { lanes: { brand: string; id: string; state: string }[] }
const kunFile = join(process.env.KUN_DIR ?? join(homedir(), "kun"), "departments/sales/lanes.json")

test("the bundled lanes are kun's file", { skip: !existsSync(kunFile) && "no kun checkout" }, () => {
  assert.deepEqual(ours, JSON.parse(readFileSync(kunFile, "utf8")), "lanes.fixture.json differs from kun's lanes.json: copy it again")
})

test("the Queue tab lists the same lanes as the bundled file, per brand", () => {
  for (const brand of QUEUE_BRANDS) {
    const app = brand.audiences.map((a) => a.id).sort()
    const file = ours.lanes.filter((l) => l.brand === brand.id).map((l) => l.id).sort()
    assert.deepEqual(app, file, brand.id)
  }
  assert.deepEqual([...new Set(ours.lanes.map((l) => l.brand))].sort(), QUEUE_BRANDS.map((b) => b.id).sort())
})

test("every lane is in a state the screen has words for", () => {
  for (const l of ours.lanes) assert.ok(["active", "waiting-for-list", "waiting-for-person", "parked"].includes(l.state), `${l.brand}/${l.id}`)
})
