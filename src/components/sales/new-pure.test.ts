import assert from "node:assert/strict"
import { test } from "node:test"

import { DAYS, LEAD_JOBS, isNothing, leadJobSpecs, rowMeta, shownRows, sourcesText } from "./new-pure.ts"

test("the sources read most first, ties by name", () => {
  assert.equal(sourcesText([{ source: "directory", n: 4 }, { source: "facebook", n: 12 }, { source: "add", n: 4 }]), "facebook 12 · add 4 · directory 4")
  assert.equal(sourcesText([]), "")
})
test("a row says its city then its source, whichever it has", () => {
  assert.equal(rowMeta({ city: "Riyadh", source: "facebook" }), "Riyadh · facebook")
  assert.equal(rowMeta({ city: null, source: "unknown" }), "unknown")
})
test("a long list folds to five; one more shows whole", () => {
  const n = (k: number) => Array.from({ length: k }, (_, i) => i)
  assert.equal(shownRows(n(6), false).hidden, 0)
  assert.deepEqual(shownRows(n(9), false), { shown: n(5), hidden: 4 })
  assert.equal(shownRows(n(9), true).shown.length, 9)
})
test("zero without an error is nothing; an error is not", () => {
  assert.equal(isNothing({ total: 0, error: null }), true)
  assert.equal(isNothing({ total: 0, error: "x" }), false)
  assert.equal(isNothing({ total: 2, error: null }), false)
})
test("the lead jobs come from the settings when listed, else with no confirm text", () => {
  const specs = leadJobSpecs([{ key: "sales-hosts", label: { en: "Hosts!", ar: "م" }, confirm: { en: "Run?", ar: "؟" } }])
  assert.equal(specs.length, LEAD_JOBS.length)
  assert.equal(specs.find((s) => s.key === "sales-hosts")?.confirm?.en, "Run?")
  assert.equal(specs.find((s) => s.key === "sales-daily")?.confirm, null)
  assert.deepEqual([...DAYS], [1, 7, 14])
})
