// node --test src/components/gate/task.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { saneCategories } from "./task.ts"

const CATS = saneCategories(JSON.parse(readFileSync(new URL("./categories.fixture.json", import.meta.url), "utf8")))

test("saneCategories tolerates anything", () => {
  assert.deepEqual(saneCategories(null), { version: 1, fallback: null, categories: [] })
  assert.deepEqual(saneCategories("x"), { version: 1, fallback: null, categories: [] })
  const f = saneCategories({ fallback: "g", categories: [{ id: "a" }, { name: "no id" }, null, { id: "g", triggers: { en: ["x", 3] } }] })
  assert.equal(f.fallback, "g")
  assert.deepEqual(f.categories.map((c) => c.id), ["a", "g"])
  assert.deepEqual(f.categories[0], { id: "a", version: 1, triggers: { en: [], ar: [] }, requires: [], deliverable: [], acceptance: [] })
  assert.deepEqual(f.categories[1]!.triggers.en, ["x"])
})

test("the fixture loads whole", () => {
  assert.equal(CATS.fallback, "general")
  assert.ok(CATS.categories.length >= 12)
})

test("category lines describe the result, never who may send, publish, commit or execute", () => {
  for (const c of CATS.categories) {
    for (const line of [...c.deliverable, ...c.acceptance]) {
      assert.ok(!/\b(nothing is (sent|published|executed)|committed on main|no edits unless)\b/i.test(line), `${c.id}: ${line}`)
    }
  }
})
