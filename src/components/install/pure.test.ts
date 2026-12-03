import assert from "node:assert/strict"
import { test } from "node:test"

import { fraction, launchTarget, rows, shouldAutoStart } from "./pure.ts"
import type { InstallSnapshot } from "./types.ts"

const snap = (over: Partial<InstallSnapshot> = {}): InstallSnapshot => ({
  running: false,
  stage: "idle",
  phase: 0,
  label: "",
  items: [],
  touches: 0,
  code: null,
  login: null,
  org: null,
  task: null,
  failure: null,
  ...over,
})

test("no catalog on this computer leads to Install, not Settings", () => {
  assert.equal(launchTarget({ catalogFound: false }), "install")
  assert.equal(launchTarget({ catalogFound: false, level: "red" }), "install")
  assert.equal(launchTarget({ catalogFound: true, level: "red" }), "settings")
  assert.equal(launchTarget({ catalogFound: true, level: "green" }), null)
  assert.equal(launchTarget({ catalogFound: true }), null)
})

test("the install starts itself once, never over a run or after a failure", () => {
  assert.equal(shouldAutoStart(snap(), false), true)
  assert.equal(shouldAutoStart(snap(), true), false)
  assert.equal(shouldAutoStart(null, false), false)
  assert.equal(shouldAutoStart(snap({ running: true, stage: "bootstrap" }), false), false)
  assert.equal(shouldAutoStart(snap({ stage: "failed", failure: "x" }), false), false)
  assert.equal(shouldAutoStart(snap({ stage: "done" }), false), false)
})

test("rows and the bar follow the snapshot", () => {
  const s = snap({ stage: "bootstrap", phase: 2, items: [{ id: "brew", ok: true, message: null }, { id: "profile", ok: false, message: "no profile" }] })
  assert.deepEqual(rows(s).map((r) => r.state), ["ok", "fail"])
  assert.ok(fraction(s) > fraction(snap({ stage: "privileged" })))
  assert.equal(fraction(snap({ stage: "done" })), 1)
  assert.ok(fraction(snap({ stage: "bootstrap", phase: 99 })) < 1)
})
