import assert from "node:assert/strict"
import { test } from "node:test"

import { fixReduce, fixedCount, idleFix, isRunning, type FixEvent, type FixState } from "./fix-pure.ts"

const run = (...events: FixEvent[]): FixState => events.reduce(fixReduce, idleFix)
const step = (id: string, status: "pass" | "fail" | "fixing" | "fixed" | "human" | "skip"): FixEvent => ({ type: "step", id, status, detail: "" })

test("only steps that needed work get a line, and keep it once fixed", () => {
  const s = run({ type: "begin" }, step("a", "pass"), step("b", "fixing"), step("c", "skip"), step("d", "human"), step("b", "fixed"), step("e", "fixed"))
  assert.deepEqual(s.listed, ["b", "d", "e"])
  assert.equal(fixedCount(s, () => undefined), 2)
  // A check after the run has the last word: the person finished `d`.
  assert.equal(fixedCount(s, (id) => (id === "d" ? "pass" : undefined)), 3)
})

test("a new run forgets the last one, and the view version only goes up", () => {
  const first = run({ type: "begin" }, step("a", "fail"), { type: "phase", phase: "done" })
  const second = fixReduce(first, { type: "begin" })
  assert.deepEqual(second.listed, [])
  assert.equal(second.phase, "install")
  assert.ok(second.version > first.version)
})

test("an error is said once", () => {
  const s = run({ type: "error", message: "x" }, { type: "error", message: "x" })
  assert.deepEqual(s.errors, ["x"])
})

test("running is the three phases", () => {
  assert.deepEqual((["idle", "install", "doctor", "agent", "done", "stopped", "failed"] as const).filter(isRunning), ["install", "doctor", "agent"])
})
