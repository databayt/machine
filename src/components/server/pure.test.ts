// node --test src/components/server/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { minutesOr, minutesText, runnerView, serverState, statusLine, validMinutes } from "./pure.ts"
import type { RunnerStatus, ServerStatus } from "./types.ts"

const status = (over: Partial<ServerStatus> = {}): ServerStatus => ({
  os: "mac",
  supported: true,
  applied: true,
  displayMinutes: { mains: 10, battery: 10 },
  lockMessage: false,
  presence: true,
  savedBefore: true,
  power: "AC Power",
  percent: null,
  wants: { minutes: 10, message: false },
  canMessage: true,
  error: null,
  ...over,
})

const runner = (over: Partial<RunnerStatus> = {}): RunnerStatus => ({
  available: true,
  supported: true,
  installed: true,
  loaded: true,
  label: "x",
  interval: 120,
  error: null,
  ...over,
})

test("only 5, 10, 15 and 30 are times; anything else reads as ten", () => {
  for (const ok of [5, 10, 15, 30]) assert.equal(validMinutes(ok), true)
  for (const bad of [0, 1, 7, 20, 60, 180, -5, 1.5, NaN, "10", null, undefined]) {
    assert.equal(validMinutes(bad), false, String(bad))
    assert.equal(minutesOr(bad), 10, String(bad))
  }
  assert.equal(minutesOr(30), 30)
})

test("minutes are worded in each language's own plural", () => {
  assert.equal(minutesText(1, false), "1 minute")
  assert.equal(minutesText(10, false), "10 minutes")
  assert.equal(minutesText(1, true), "دقيقة واحدة")
  assert.equal(minutesText(2, true), "دقيقتين")
  assert.equal(minutesText(5, true), "5 دقائق")
  assert.equal(minutesText(10, true), "10 دقائق")
  assert.equal(minutesText(15, true), "15 دقيقة")
  assert.equal(minutesText(30, true), "30 دقيقة")
})

test("the switch's state: unknown is not applied, applied without presence is idle", () => {
  assert.equal(serverState(null), "unknown")
  assert.equal(serverState(undefined), "unknown")
  assert.equal(serverState(status({ supported: false, applied: true })), "unsupported")
  assert.equal(serverState(status({ applied: false })), "off")
  assert.equal(serverState(status()), "on")
  assert.equal(serverState(status({ presence: false })), "on-idle")
})

test("on and healthy: screen time, stays awake, settings saved", () => {
  assert.equal(statusLine(status(), false), "Screen goes dark after 10 minutes · stays awake · your own settings are saved for undo")
  assert.equal(statusLine(status(), true), "تُظلم الشاشة بعد 10 دقائق · يبقى مستيقظاً · إعداداتك محفوظة للتراجع")
})

test("on but nothing keeps it awake says so, and a missing before-state says what undo does", () => {
  const line = statusLine(status({ presence: false, savedBefore: false }), false)
  assert.match(line, /nothing keeps this computer awake yet/)
  assert.match(line, /undo goes back to the usual defaults/)
  assert.match(statusLine(status({ presence: false }), true), /لا شيء يُبقي هذا الحاسوب مستيقظاً بعد/)
})

test("mains and battery are named only when they differ or only one is known", () => {
  assert.match(statusLine(status({ displayMinutes: { mains: 15, battery: 5 } }), false), /^Screen goes dark after 15 minutes on mains, 5 minutes on battery · /)
  assert.match(statusLine(status({ displayMinutes: { mains: 15, battery: null } }), false), /^Screen goes dark after 15 minutes on mains · /)
  assert.match(statusLine(status({ displayMinutes: { mains: null, battery: 5 } }), false), /^Screen goes dark after 5 minutes on battery · /)
  // No time known at all: the sentence starts with what is known.
  assert.match(statusLine(status({ displayMinutes: { mains: null, battery: null } }), false), /^stays awake · /)
  assert.match(statusLine(status({ displayMinutes: { mains: 15, battery: 5 } }), true), /^تُظلم الشاشة بعد 15 دقيقة على الكهرباء، و5 دقائق على البطارية · /)
})

test("a lock-screen note is mentioned only when it is on", () => {
  assert.doesNotMatch(statusLine(status(), false), /lock-screen/)
  assert.match(statusLine(status({ lockMessage: true }), false), /lock-screen note is on$/)
})

test("off, unsupported and unknown each get one plain line", () => {
  assert.equal(statusLine(status({ applied: false }), false), "Server mode is off. The screen follows this computer's own settings.")
  assert.equal(statusLine(status({ supported: false, applied: false }), false), "Server mode is not available on this computer yet.")
  assert.equal(statusLine(status({ supported: false, error: "node is missing" }), false), "node is missing")
  assert.equal(statusLine(null, false), "Could not read this computer's state.")
  assert.equal(statusLine(null, true), "تعذّرت قراءة حالة هذا الحاسوب.")
})

test("the runner: unknown is off and disabled, an older kun is the same with a line", () => {
  assert.deepEqual(runnerView(null), { checked: false, disabled: true, old: false })
  assert.deepEqual(runnerView(undefined), { checked: false, disabled: true, old: false })
  assert.deepEqual(runnerView(runner({ available: false })), { checked: false, disabled: true, old: true })
  assert.deepEqual(runnerView(runner({ supported: false })), { checked: false, disabled: true, old: false })
  assert.deepEqual(runnerView(runner()), { checked: true, disabled: false, old: false })
  // Written but not loaded is off; loaded without the file cannot be on.
  assert.equal(runnerView(runner({ loaded: false })).checked, false)
  assert.equal(runnerView(runner({ installed: false })).checked, false)
})
