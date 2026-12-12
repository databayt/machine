// node --test src/components/docs/loop-switches-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { FlowStep } from "./config.ts"
import { brandsInOrder, checkNumber, choicesWith, modelLabel, controlsOf, emptyConfig, hasControl, currentOf, isConflict, isForbidden, LOOP_CONTROLS_OF, LOOP_SHAPE, NAME_OF, pathOf, putBody, readDoc, withControl, type ControlKey, type LoopConfig } from "./loop-switches-pure.ts"
import { OUTREACH_CHARTS } from "./stations/outreach-chart.ts"
import { SOCIAL_CHARTS } from "./stations/social-chart.ts"

const cards = (steps: FlowStep[], into: string[] = []): string[] => {
  for (const s of steps) (into.push(s.text.en), (s.branches ?? []).forEach((b) => cards(b.steps, into)))
  return into
}
const textsOf = (charts: Record<string, { steps: FlowStep[] }[]>) => Object.values(charts).flatMap((ph) => ph.flatMap((p) => cards(p.steps)))

const get = (obj: unknown, path: string[]): unknown => path.reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj)

test("every control sits on a real card of its own loop, and is a real path of that loop's config", () => {
  const social = textsOf(SOCIAL_CHARTS)
  const outreach = textsOf(OUTREACH_CHARTS)
  for (const [card, { loop, keys }] of Object.entries(LOOP_CONTROLS_OF)) {
    assert.ok((loop === "social" ? social : outreach).includes(card), `${card} is not a card of the ${loop} line`)
    assert.ok(!(loop === "social" ? outreach : social).includes(card), `${card} is on both lines`)
    assert.ok(keys.length > 0, card)
    const config = emptyConfig(loop)
    for (const k of keys) {
      assert.ok(hasControl(loop, k), `${card}: ${loop} has no ${k}`)
      if (k !== "networks") assert.notEqual(get(config, pathOf(k)), undefined, `${card}: ${k} is not a path of the config`)
      assert.ok(NAME_OF[k] || k === "networks", `${k} has no name`)
    }
  }
})

test("every model step and number the brief names has a card, and every card is in the loop it serves", () => {
  const used = new Set(Object.values(LOOP_CONTROLS_OF).flatMap((v) => v.keys))
  for (const k of ["networks", "model:rewrite", "model:digest", "model:chat", "model:enrich", "num:stockFloor", "num:digestEvery", "num:pauseMinutes", "num:dailyCap", "num:quietStart", "num:quietEnd", "num:cronTime"] as ControlKey[]) assert.ok(used.has(k), k)
  for (const loop of ["social", "outreach"] as const) for (const m of LOOP_SHAPE[loop].models) assert.ok(used.has(`model:${m}`), `${loop} ${m}`)
  assert.equal(controlsOf("Nothing like it"), null)
  assert.deepEqual(controlsOf("The cap is one number a day"), { loop: "outreach", keys: ["num:dailyCap"] })
  assert.deepEqual(pathOf("model:chat"), ["models", "chat"])
  assert.deepEqual(pathOf("num:cronTime"), ["numbers", "cronTime"])
  assert.deepEqual(pathOf("networks"), ["brands"])
})

test("a number is a whole number in its range and a time is HH:MM; nothing else gets in", () => {
  assert.equal(checkNumber("dailyCap", "40"), 40)
  assert.equal(checkNumber("dailyCap", 500), 500)
  assert.equal(checkNumber("dailyCap", "501"), null)
  assert.equal(checkNumber("dailyCap", "-1"), null)
  assert.equal(checkNumber("dailyCap", "4.5"), null)
  assert.equal(checkNumber("digestEvery", "0"), null)
  assert.equal(checkNumber("digestEvery", "10"), 10)
  assert.equal(checkNumber("pauseMinutes", "1441"), null)
  assert.equal(checkNumber("quietStart", "09:00"), "09:00")
  assert.equal(checkNumber("quietEnd", "9:00"), null)
  assert.equal(checkNumber("cronTime", "24:00"), null)
})

test("a change is a copy, and a bad value changes nothing", () => {
  const base: LoopConfig = { ...emptyConfig("outreach"), brands: { hogwarts: { networks: { whatsapp: { on: true }, sms: { on: false, shareWith: "whatsapp" } } } } }
  const snap = JSON.stringify(base)
  assert.equal(withControl(base, "num:dailyCap", "30").numbers.dailyCap, 30)
  assert.equal(withControl(base, "num:dailyCap", "9999"), base)
  assert.equal(withControl(base, "model:chat", "sonnet").models.chat, "sonnet")
  const off = withControl(base, "networks", false, { brand: "hogwarts", channel: "whatsapp" })
  assert.equal(off.brands.hogwarts.networks.whatsapp.on, false)
  assert.equal(off.brands.hogwarts.networks.sms.shareWith, "whatsapp")
  assert.equal(withControl(base, "networks", false, { brand: "kun", channel: "x" }), base)
  assert.equal(JSON.stringify(base), snap)
})

test("a document is read only when it is one, a 409 is a conflict, and the body carries the base version", () => {
  const doc = readDoc({ loop: "social", version: 3, updatedAt: "t", updatedBy: "abdout", config: { brands: {}, models: { rewrite: "haiku" }, numbers: { stockFloor: 5 } } })
  assert.equal(doc?.version, 3)
  assert.equal(doc?.config.models.rewrite, "haiku")
  assert.equal(readDoc({ loop: "other", version: 1, config: {} }), null)
  assert.equal(readDoc(null), null)
  assert.equal(readDoc({ loop: "social", version: "1", config: {} }), null)
  const conflict = { status: 409, message: "version_conflict", body: { error: "version_conflict", current: { loop: "social", version: 4, config: {} } } }
  assert.ok(isConflict(conflict))
  assert.equal(currentOf(conflict)?.version, 4)
  assert.equal(currentOf({ status: 409, message: "x", body: null }), null)
  assert.ok(!isConflict({ status: 500, message: "refused", body: null }))
  assert.ok(isForbidden({ status: 403, message: "forbidden", body: { error: "forbidden" } }))
  assert.ok(!isForbidden(conflict))
  assert.equal(modelLabel("claude-sonnet-5-5"), "Sonnet")
  assert.deepEqual(putBody(3, emptyConfig("social")).baseVersion, 3)
  assert.deepEqual(choicesWith("gpt-x"), ["gpt-x", "claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"])
  assert.deepEqual(choicesWith("claude-haiku-5-5").length, 3)
  assert.deepEqual(brandsInOrder(["databayt", "zeta", "kun", "mkan", "hogwarts"]), ["hogwarts", "mkan", "kun", "databayt", "zeta"])
})
