// node --test src/components/long/pure.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { errorLine, longOffer, nextPhase, progressText, runAction, runForTask, runRef, runState, shouldPoll, stateText } from "./pure.ts"
import type { LongList, LongRun } from "./types.ts"

const ID = "databayt/hogwarts#501"

const run = (over: Partial<LongRun> = {}): LongRun => ({
  n: 10,
  repo: "databayt/hogwarts",
  title: "long: x",
  url: "https://github.com/databayt/hogwarts/issues/10",
  running: true,
  paused: false,
  last: null,
  parent: ID,
  private: false,
  steps: [
    { text: "one", done: true },
    { text: "two", done: false },
  ],
  done: 1,
  total: 2,
  ...over,
})

const list = (runs: LongRun[], over: Partial<LongList> = {}): LongList => ({ available: true, runs, error: null, ...over })

test("a run belongs to the task named as its parent, and only when kun answered", () => {
  assert.equal(runForTask(list([run()]), ID)?.n, 10)
  assert.equal(runForTask(list([run({ parent: "databayt/hogwarts#502" })]), ID), null)
  assert.equal(runForTask(list([run({ parent: null })]), ID), null)
  assert.equal(runForTask(list([run()], { available: false }), ID), null)
  assert.equal(runForTask(null, ID), null)
  assert.equal(runForTask(list([run()]), null), null)
})

test("the card offers the button, the run's line, or nothing: unknown is nothing", () => {
  assert.equal(longOffer(list([]), ID), "go")
  assert.equal(longOffer(list([run()]), ID), "run")
  assert.equal(longOffer(list([], { available: false }), ID), "none")
  assert.equal(longOffer(null, ID), "none")
  assert.equal(longOffer(undefined, ID), "none")
  assert.equal(longOffer(list([]), null), "none")
})

test("polling needs a visible view and a run or a start; never in the background", () => {
  assert.equal(shouldPoll({ visible: true, hasRun: true, justStarted: false }), true)
  assert.equal(shouldPoll({ visible: true, hasRun: false, justStarted: true }), true)
  assert.equal(shouldPoll({ visible: true, hasRun: false, justStarted: false }), false)
  assert.equal(shouldPoll({ visible: false, hasRun: true, justStarted: true }), false)
})

test("a run reads as running, paused, finished or stopped, with the matching action", () => {
  assert.equal(runState(run()), "running")
  assert.equal(runState(run({ running: false, paused: true })), "paused")
  // Paused wins over a loop that is still winding down.
  assert.equal(runState(run({ running: true, paused: true })), "paused")
  assert.equal(runState(run({ running: false, done: 2, total: 2 })), "finished")
  assert.equal(runState(run({ running: false, done: 0, total: 0 })), "stopped")
  assert.equal(runState(run({ running: false })), "stopped")
  assert.equal(runAction("running"), "stop")
  assert.equal(runAction("paused"), "resume")
  assert.equal(runAction("stopped"), "resume")
  assert.equal(runAction("finished"), null)
})

test("the child issue and the progress are plain ltr text", () => {
  assert.equal(runRef(run()), "hogwarts#10")
  assert.equal(runRef(run({ repo: "kun", n: 3 })), "kun#3")
  assert.equal(progressText(run()), "1/2")
  assert.equal(stateText("running", false), "Running")
  assert.equal(stateText("paused", true), "متوقف مؤقتاً")
})

test("the button takes two taps: only Start from the question begins", () => {
  assert.equal(nextPhase("idle", "tap"), "confirm")
  // Start with no question asked does nothing.
  assert.equal(nextPhase("idle", "start"), "idle")
  assert.equal(nextPhase("confirm", "start"), "starting")
  assert.equal(nextPhase("confirm", "cancel"), "idle")
  // While starting a tap or a cancel changes nothing.
  assert.equal(nextPhase("starting", "tap"), "starting")
  assert.equal(nextPhase("starting", "cancel"), "starting")
  assert.equal(nextPhase("starting", "start"), "starting")
  assert.equal(nextPhase("starting", "ok"), "idle")
  assert.equal(nextPhase("starting", "fail"), "failed")
  // A late answer with nothing started is ignored.
  assert.equal(nextPhase("idle", "fail"), "idle")
  assert.equal(nextPhase("confirm", "ok"), "confirm")
  // After a failure the next tap asks again; it never restarts on its own.
  assert.equal(nextPhase("failed", "tap"), "confirm")
  assert.equal(nextPhase("failed", "start"), "failed")
})

test("a failure is one short line", () => {
  assert.equal(errorLine(new Error("Error: a long run for this issue already exists")), "a long run for this issue already exists")
  assert.equal(errorLine("refused: a secret\nmore"), "refused: a secret")
  assert.equal(errorLine("x".repeat(500)).length, 200)
  assert.equal(errorLine(42), "")
})
