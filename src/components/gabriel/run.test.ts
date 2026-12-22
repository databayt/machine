// node --test src/components/gabriel/run.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { canRun, limitOf, runLabel, runLine, stepState } from "./run-pure.ts"
import type { PlanRun, RunState } from "./types.ts"

const run = (state: RunState, more: Partial<PlanRun> = {}): PlanRun => ({ parent: "kun#9", state, step: { ref: "kun#1", title: "one", n: 1, lane: "build" }, steps: state === "running" ? [{ ref: "kun#1", title: "one", n: 1, lane: "build" }] : [], missing: [], refs: [], reason: null, ...more })

test("the chat's mode is the limit of a plan's run", () => {
  assert.equal(limitOf("plan"), "open")
  assert.deepEqual([limitOf("manual"), limitOf("acceptedits")], ["step", "step"])
  assert.deepEqual([limitOf("auto"), limitOf("bypass")], ["all", "all"])
})

test("a run that goes on or is done has no button; every other state can go again", () => {
  assert.deepEqual([canRun(run("running"), "all"), canRun(run("done"), "all")], [false, false])
  assert.ok(canRun(null, "all") && canRun(run("held"), "step") && canRun(run("stopped"), "all"))
  assert.equal(runLabel(run("waiting")).en, "Run the next step")
  assert.equal(runLabel(run("failed")).en, "Run again")
})

test("plan mode runs no step of a plan that is already open", () => {
  assert.deepEqual([canRun(null, "open"), canRun(run("waiting"), "open"), canRun(run("failed"), "open")], [false, false, false])
})

test("a stop says why in both languages", () => {
  assert.deepEqual(runLine(run("held", { missing: ["no commit", "CI is failure"] }), false).detail, "no commit · CI is failure")
  assert.equal(runLine(run("failed", { reason: "node is not installed" }), true).detail, "node is not installed")
  assert.equal(runLine(run("needs-owner", { refs: ["kun#2", "kun#3"] }), false).detail, "kun#2, kun#3")
  assert.equal(runLine(run("done"), false).detail, null)
})

test("the running step reads as running before GitHub says so, and a closed one stays closed", () => {
  assert.equal(stepState("kun#1", "ready", run("running")), "running")
  assert.equal(stepState("kun#2", "blocked", run("running")), "blocked")
  assert.equal(stepState("kun#1", "closed", run("running")), "closed")
  assert.equal(stepState("kun#1", "ready", run("failed")), "failed")
  assert.equal(stepState("kun#1", null, null), null)
})

test("two steps running side by side both read as running", () => {
  const two = run("running", { steps: [1, 2].map((n) => ({ ref: `kun#${n}`, title: "t", n, lane: "build" })) })
  assert.deepEqual(["kun#1", "kun#2", "kun#3"].map((r) => stepState(r, "ready", two)), ["running", "running", "ready"])
})
