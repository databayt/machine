// node --test src/components/pack/formula-id.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { canonical, isFilmFormula, isSpecFormula, listedId, same } from "./formula-id.ts"

test("canonical maps an old id to the new one and keeps new and unknown ids", () => {
  assert.equal(canonical("sales.quote.school"), "sales.deals.quote")
  assert.equal(canonical("video.stage.brief"), "video.script.brief")
  assert.equal(canonical("video.order.blender"), "video.edit.blender-order")
  assert.equal(canonical("ceo.week.allocate"), "ceo.allocate")
  assert.equal(canonical("video.script.brief"), "video.script.brief")
  assert.equal(canonical("nope.x.y"), "nope.x.y")
  assert.equal(canonical("$comment"), "$comment")
  assert.equal(canonical("constructor"), "constructor")
})

test("same compares across layouts", () => {
  assert.ok(same("video.spec.stage", "video.production.spec"))
  assert.ok(same("video.production.spec", "video.spec.stage"))
  assert.ok(same("sales.deals.quote", "sales.deals.quote"))
  assert.ok(!same("video.stage.brief", "video.stage.research"))
  assert.ok(isSpecFormula("video.spec.stage") && isSpecFormula("video.production.spec"))
  assert.ok(!isSpecFormula("video.stage.qa") && !isSpecFormula(undefined))
})

test("listedId returns the id the list gave, old or new", () => {
  assert.equal(listedId([{ id: "video.spec.stage" }], "video.production.spec"), "video.spec.stage")
  assert.equal(listedId([{ id: "video.production.spec" }], "video.production.spec"), "video.production.spec")
  assert.equal(listedId([{ id: "video.production.qa" }], "video.production.spec"), null)
  assert.equal(listedId(null, "video.production.spec"), null)
})

test("isFilmFormula covers stages, orders, gates, continue, run and the spec in either layout", () => {
  for (const id of ["video.stage.qa", "video.production.qa", "video.order.blender", "video.edit.blender-order", "video.gate.look", "video.production.look-gate", "video.film.continue", "video.production.continue", "video.spec.stage", "video.production.spec"])
    assert.ok(isFilmFormula(id), id)
  for (const id of ["video.film.plan", "video.production.plan", "sales.deals.quote"]) assert.ok(!isFilmFormula(id), id)
})
