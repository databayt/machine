import assert from "node:assert/strict"
import { test } from "node:test"

import { dotClass, dotTitle, isSeatConfigStep, setupHref, type Health } from "./health.ts"

const m = (id: string, stage = "s") => ({ id, title: { en: `T ${id}`, ar: `ع ${id}` }, stage })
const red: Health = { level: "red", missing: [m("a", "tools"), m("b"), m("c"), m("d")] }

test("dot colour follows the level; unknown is a neutral outline", () => {
  assert.match(dotClass("green"), /size-2 .*rounded-full .*emerald/)
  assert.match(dotClass("red"), /destructive/)
  assert.match(dotClass("unknown"), /muted-foreground/)
})

test("tooltip names the count and at most three missing steps", () => {
  const en = dotTitle(red, false)
  assert.match(en, /4 core steps missing/)
  assert.match(en, /T a\nT b\nT c\n…/)
  assert.doesNotMatch(en, /T d/)
  assert.match(dotTitle(red, true), /ع a/)
  assert.equal(dotTitle({ level: "green", missing: [] }, false), "Ready")
})

test("only red and orange send a click to setup, on the first missing step", () => {
  assert.equal(setupHref(red, "en"), "/en/setup/?stage=tools&step=a")
  assert.equal(setupHref({ level: "orange", missing: [m("x y", "st")] }, "ar"), "/ar/setup/?stage=st&step=x%20y")
  assert.equal(setupHref({ level: "green", missing: [] }, "en"), null)
  assert.equal(setupHref({ level: "unknown", missing: [m("a")] }, "en"), null)
  assert.equal(setupHref({ level: "red", missing: [] }, "en"), null)
  assert.equal(setupHref(undefined, "en"), null)
})

test("seat config steps are recognised", () => {
  assert.equal(isSeatConfigStep("seat.gemini.config"), true)
  assert.equal(isSeatConfigStep("seat.gemini.login"), false)
  assert.equal(isSeatConfigStep("tool.config"), false)
})
