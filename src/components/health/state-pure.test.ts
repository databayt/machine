// node --test src/components/health/state-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { updateState, updateTrouble } from "./state-pure.ts"

const error = (version: string, stage: "install" | "exit-install" = "install") => ({ stuck: false, lastError: { version, stage, message: "no space", at: 1 } })
const next = (staged: boolean) => ({ staged, version: "0.4.0" })

test("a newer version waits by itself; only a failure asks for a look", () => {
  assert.equal(updateState(null, null), "current")
  assert.equal(updateState(next(false), { lastError: null }), "waiting")
  assert.equal(updateState(next(true), error("0.4.0")), "waiting", "ready outranks an old failure")
  assert.equal(updateState(next(false), error("0.4.0")), "failed")
})

test("the bell names a version that failed to install, never a check that was offline", () => {
  assert.deepEqual(updateTrouble(next(false), error("0.4.0")), { version: "0.4.0", why: "failed" })
  assert.equal(updateTrouble(next(false), error("0.3.0")), null)
  assert.equal(updateTrouble(next(true), error("0.4.0")), null)
  assert.equal(updateTrouble(null, error("0.4.0")), null)
})

test("a Windows installer that did not finish stays a failure when the update is downloaded again", () => {
  assert.equal(updateState(next(true), error("0.4.0", "exit-install")), "failed")
  assert.equal(updateTrouble(next(true), error("0.4.0", "exit-install"))?.why, "failed")
})

test("an update held off for days is said", () => {
  assert.equal(updateTrouble(next(true), { lastError: null, stuck: true })?.why, "stuck")
  assert.equal(updateTrouble(next(true), { lastError: null, stuck: false }), null)
})
