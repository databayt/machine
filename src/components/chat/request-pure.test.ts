import assert from "node:assert/strict"
import { test } from "node:test"
import { requestSignals } from "./request-pure.ts"

const focus = { sub: "social", block: "", blockPath: "src/x", issue: null }
const panel = { formula: null, picks: { brand: "Mkan", empty: " " }, sentence: { en: "Mkan post", ar: "منشور مكان" } }

test("the selects and the panel are said once, empty ones not at all", () => {
  const s = requestSignals({ focus, panel, isAr: false, model: "", agent: "kun" })
  assert.deepEqual(s.panel, [{ key: "brand", value: "Mkan" }])
  assert.deepEqual([s.sub, s.block, s.blockPath, s.panelLine, s.model, s.agent], ["social", null, null, "Mkan post", null, "kun"])
  assert.equal(requestSignals({ focus, panel, isAr: true }).panelLine, "منشور مكان")
})

test("a panel that composed a formula, or none, adds no choices", () => {
  assert.deepEqual(requestSignals({ focus, panel: { ...panel, formula: "marketing.draft.write" }, isAr: false }).panel, [])
  assert.deepEqual(requestSignals({ focus, panel: null, isAr: false }).panelLine, null)
})
