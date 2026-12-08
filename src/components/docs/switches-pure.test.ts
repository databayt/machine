// node --test src/components/docs/switches-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import type { FlowStep } from "./config.ts"
import { stateOf, SWITCH_COPY, SWITCH_DEFAULTS, SWITCHES_OF, switchesFrom, switchesOf, withSwitch } from "./switches-pure.ts"
import { CHAT_CHART } from "./stations/chat-chart.ts"

const cards = (steps: FlowStep[], into: string[] = []): string[] => {
  for (const s of steps) (into.push(s.text.en), (s.branches ?? []).forEach((b) => cards(b.steps, into)))
  return into
}

test("each switch sits on the cards the brief names, and every one of them is a card of the chart", () => {
  const all = CHAT_CHART.flatMap((p) => cards(p.steps))
  for (const k of Object.keys(SWITCHES_OF)) assert.ok(all.includes(k), k)
  assert.deepEqual(switchesOf("The work starts"), ["aware"])
  assert.deepEqual(switchesOf("Tap one, or go on"), ["askFirst"])
  assert.deepEqual(switchesOf("Does a first message name a formula?"), ["askFirst"])
  assert.deepEqual(switchesOf("Fine-tune it in the New tab"), ["autoStart"])
  assert.deepEqual(switchesOf("The round button sends it"), ["autoStart"])
  assert.deepEqual(switchesOf("Repo"), [])
})

test("all three are on by default, and an older file with none of them reads as on", () => {
  assert.deepEqual(SWITCH_DEFAULTS, { aware: true, askFirst: true, autoStart: true })
  assert.deepEqual(switchesFrom({}), SWITCH_DEFAULTS)
  assert.deepEqual(switchesFrom(null), SWITCH_DEFAULTS)
  assert.deepEqual(switchesFrom({ aware: false }), { aware: false, askFirst: true, autoStart: true })
})

test("with askFirst off, autoStart shows off and is locked; with it on, autoStart is its own value", () => {
  assert.deepEqual(stateOf("autoStart", { aware: true, askFirst: false, autoStart: true }), { on: false, locked: true })
  assert.deepEqual(stateOf("autoStart", { aware: true, askFirst: true, autoStart: true }), { on: true, locked: false })
  assert.deepEqual(stateOf("autoStart", { aware: true, askFirst: true, autoStart: false }), { on: false, locked: false })
  assert.deepEqual(stateOf("aware", { aware: false, askFirst: false, autoStart: true }), { on: false, locked: false })
})

test("saving one setting changes only that one, on the settings as stored now", () => {
  const stored = { person: "x", front: "local", model_policy: "opus", fallback: "ask", aware: true, askFirst: true, autoStart: true }
  const out = withSwitch(stored, "aware", false)
  assert.deepEqual(out, { ...stored, aware: false })
  assert.equal(stored.aware, true)
  // a copy read earlier would carry an old `front`; the caller hands the fresh one, and nothing else of it is touched
  const fresh = { ...stored, front: "both" }
  assert.equal(withSwitch(fresh, "askFirst", false).front, "both")
})

test("autoStart cannot be turned on while askFirst is off, and can be turned off", () => {
  const s = { aware: true, askFirst: false, autoStart: false }
  assert.equal(withSwitch(s, "autoStart", true), s)
  assert.equal(withSwitch({ ...s, autoStart: true }, "autoStart", false).autoStart, false)
})

test("every switch has a name and a note in both languages", () => {
  for (const [k, c] of Object.entries(SWITCH_COPY)) assert.ok(c.name.en && c.name.ar && c.note.en && c.note.ar && /[؀-ۿ]/.test(c.name.ar + c.note.ar), k)
})
