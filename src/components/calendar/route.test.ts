// node --test src/components/calendar/route.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { BOXES } from "./config.ts"
import { defaultBox, hrefFor, readQuery } from "./route.ts"


const q = (s: string) => new URLSearchParams(s)

test("the address: view, day and mailbox, with safe fallbacks", () => {
  assert.deepEqual(readQuery(q("view=day&d=2026-12-20&box=sales"), "2026-12-01"), { view: "day", day: "2026-12-20", box: "sales" })
  assert.deepEqual(readQuery(q(""), "2026-12-01"), { view: "week", day: "2026-12-01", box: "hi" })
  assert.deepEqual(readQuery(q("view=year&d=nope&box=other"), "2026-12-01"), { view: "week", day: "2026-12-01", box: "hi" })
  assert.equal(readQuery(q("item=sales"), "2026-12-01").box, "sales")
  assert.equal(hrefFor("ar", { view: "month", day: "2026-12-20", box: "hi" }), "/ar/calendar/?view=month&d=2026-12-20&box=hi")
  assert.equal(defaultBox("sales"), "sales")
  assert.equal(defaultBox("Business"), "sales")
  assert.equal(defaultBox(""), "hi")
  assert.equal(BOXES[0].address, "hi@databayt.org")
})
