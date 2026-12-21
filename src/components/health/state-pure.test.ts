// node --test src/components/health/state-pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { failedVersion, updateState } from "./state-pure.ts"

const error = (version: string) => ({ lastError: { version, stage: "install" as const, message: "no space", at: 1 } })
const next = (staged: boolean) => ({ staged, version: "0.4.0" })

test("a newer version waits by itself; only a failure asks for a look", () => {
  assert.equal(updateState(null, null), "current")
  assert.equal(updateState(next(false), { lastError: null }), "waiting")
  assert.equal(updateState(next(true), error("0.4.0")), "waiting", "ready outranks an old failure")
  assert.equal(updateState(next(false), error("0.4.0")), "failed")
})

test("the bell names a version that failed to install, never a check that was offline", () => {
  assert.equal(failedVersion(next(false), error("0.4.0")), "0.4.0")
  assert.equal(failedVersion(next(false), error("0.3.0")), null)
  assert.equal(failedVersion(next(true), error("0.4.0")), null)
  assert.equal(failedVersion(null, error("0.4.0")), null)
})
