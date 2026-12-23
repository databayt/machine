// node --test src/components/gear/within.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { parseSettings } from "./pure.ts"
import { partsOf, rowIdOf, rowTabs } from "./within.ts"

const label = { en: "x", ar: "x" }
const doc = parseSettings({
  tabs: [
    { id: "wave", label, source: "sales-wave" },
    { id: "out", label, source: "sales-out" },
    { id: "today", label, source: "sales-today" },
    { id: "viewings", label, source: "mkan-viewings" },
    { id: "new", label, source: "sales-new", within: ["today", "viewings"] },
    { id: "line", label, source: "sales-line", within: ["out"] },
  ],
})!
const without = (...ids: string[]) => doc.tabs.filter((t) => !ids.includes(t.id))

test("a tab within another leaves the row and is drawn in its host", () => {
  assert.deepEqual(rowTabs(doc.tabs).map((t) => t.id), ["wave", "out", "today", "viewings"])
  assert.deepEqual(partsOf("today", doc.tabs).map((t) => t.id), ["new"])
  assert.deepEqual(partsOf("viewings", doc.tabs), [], "only the first host on screen draws it")
})

test("the next host takes it when the first is not on screen, and with none it stands in the row: no tab is ever lost", () => {
  assert.deepEqual(partsOf("viewings", without("today")).map((t) => t.id), ["new"])
  assert.ok(rowTabs(without("today", "viewings")).some((t) => t.id === "new"))
  for (const tabs of [doc.tabs, without("today"), without("out"), without("today", "viewings", "out")]) {
    const drawn = rowTabs(tabs).flatMap((t) => [t.id, ...partsOf(t.id, tabs).map((p) => p.id)])
    assert.deepEqual(drawn.sort(), tabs.map((t) => t.id).sort())
  }
})

test("opening a held tab opens its host", () => {
  assert.equal(rowIdOf("line", doc.tabs), "out")
  assert.equal(rowIdOf("wave", doc.tabs), "wave")
  assert.equal(rowIdOf("gone", doc.tabs), "gone")
})
