// node --test src/components/gear/enough.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { AUTO_START_MS, type EnoughEnv, type EnoughEvent, type EnoughState, compKey, initialEnough, levelOf, progressOf, ringOn, startsAlone, step, touchedSlots } from "./enough.ts"

const ENV: EnoughEnv = { autoStart: true, busy: false, open: true }
const A = compKey({ formula: "sales.quote", set: { school: "Al-Ibda" } })!
const B = compKey({ formula: "sales.quote", set: { school: "Other" } })!

/** Runs events in order, each at its own time. */
function run(events: [number, EnoughEvent][], env: EnoughEnv = ENV, from: EnoughState = initialEnough): EnoughState {
  return events.reduce((s, [at, e]) => step(s, e, env, at), from)
}
/** The person touched a pick that changed the choices, the composition came back, and Rust said ready (all at `t`). */
const touchedReady = (t: number, comp = A, questions = 2): [number, EnoughEvent][] => [
  [t, { t: "touch", key: "school", changed: true }],
  [t, { t: "composed", comp }],
  [t, { t: "answer", comp, ready: true, questions }],
]

test("the level: no formula or not ready is more, ready with questions is enough, nothing left is full", () => {
  assert.equal(levelOf(initialEnough), "more")
  assert.equal(levelOf({ ...initialEnough, comp: A, ready: null }), "more")
  assert.equal(levelOf({ ...initialEnough, comp: A, ready: false, questions: null }), "more")
  assert.equal(levelOf({ ...initialEnough, comp: A, ready: true, questions: 2 }), "enough")
  assert.equal(levelOf({ ...initialEnough, comp: A, ready: true, questions: 0 }), "full")
  assert.equal(levelOf({ ...initialEnough, comp: null, ready: true, questions: 0 }), "more", "no formula")
  assert.equal(levelOf({ ...initialEnough, comp: A, ready: true, questions: 0, pending: true }), "more", "a newer composition is on its way")
})

test("a composition key ignores the reserved `new` slot and the order of slots; no formula has none", () => {
  assert.equal(compKey({ formula: "f", set: { b: "2", a: "1" } }), compKey({ formula: "f", set: { a: "1", b: "2", new: "1" } }))
  assert.notEqual(compKey({ formula: "f", set: { a: "1" } }), compKey({ formula: "f", set: { a: "2" } }))
  assert.equal(compKey({ formula: null, set: {} }), null)
  assert.equal(compKey(null), null)
})

test("a touched, ready composition runs the ring from the moment it is ready, and fires after 5 seconds, once", () => {
  let s = run(touchedReady(1000))
  assert.equal(s.since, 1000)
  assert.equal(progressOf(s, 1000), 0)
  assert.equal(progressOf(s, 3500), 0.5)
  s = step(s, { t: "tick" }, ENV, 1000 + AUTO_START_MS - 1)
  assert.equal(s.fires, 0)
  s = step(s, { t: "tick" }, ENV, 1000 + AUTO_START_MS)
  assert.equal(s.fires, 1)
  assert.equal(s.since, null)
  assert.equal(progressOf(s, 9000), null)
  // Never twice for the same composition, however long it waits or is touched again with no change.
  s = run([[7000, { t: "tick" }], [9000, { t: "touch", key: "school", changed: false }], [20000, { t: "tick" }]], ENV, s)
  assert.equal(s.fires, 1)
  assert.equal(s.since, null)
})

test("a film never starts by itself; the other departments follow the setting", () => {
  assert.equal(startsAlone("video", true), false)
  assert.equal(startsAlone("sales", true), true)
  assert.equal(startsAlone("sales", false), false)
  const s = step(run(touchedReady(0), { ...ENV, autoStart: startsAlone("video", true) }), { t: "tick" }, { ...ENV, autoStart: startsAlone("video", true) }, 60000)
  assert.equal(s.since, null)
  assert.equal(s.fires, 0)
})

test("not with a required detail open", () => {
  const s = run([
    [0, { t: "touch", key: "school", changed: true }],
    [0, { t: "composed", comp: A }],
    [0, { t: "answer", comp: A, ready: false, questions: 0 }],
    [60000, { t: "tick" }],
  ])
  assert.equal(s.since, null)
  assert.equal(s.fires, 0)
  assert.equal(levelOf(s), "more")
})

test("not from remembered choices alone: a ready composition with no touch never starts", () => {
  const s = run([
    [0, { t: "composed", comp: A }],
    [0, { t: "answer", comp: A, ready: true, questions: 0 }],
    [60000, { t: "tick" }],
  ])
  assert.equal(levelOf(s), "full")
  assert.equal(s.since, null)
  assert.equal(s.fires, 0)
})

test("a touch starts the five seconds again, so it never leaves while the person is tuning", () => {
  let s = run(touchedReady(0))
  s = step(s, { t: "tick" }, ENV, 4000)
  assert.equal(s.fires, 0)
  // A touch that changes nothing (the same chip again): the clock restarts at the next look.
  s = step(s, { t: "touch", key: "school", changed: false }, ENV, 4500)
  assert.equal(s.since, 4500)
  s = step(s, { t: "tick" }, ENV, 4500 + AUTO_START_MS - 1)
  assert.equal(s.fires, 0)
  // A touch that changes the choices waits for its composition and its answer; the old answer does not count.
  s = step(s, { t: "touch", key: "school", changed: true }, ENV, 9000)
  assert.equal(s.since, null)
  assert.equal(levelOf(s), "more")
  s = step(s, { t: "tick" }, ENV, 15000)
  assert.equal(s.fires, 0)
  s = run([[15000, { t: "composed", comp: B }], [15100, { t: "answer", comp: B, ready: true, questions: 1 }]], ENV, s)
  assert.equal(s.since, 15100)
  s = step(s, { t: "tick" }, ENV, 15100 + AUTO_START_MS)
  assert.equal(s.fires, 1)
  assert.equal(s.firedFor, B)
})

test("an answer for an older composition is ignored", () => {
  let s = run([[0, { t: "touch", key: "school", changed: true }], [0, { t: "composed", comp: B }]])
  s = step(s, { t: "answer", comp: A, ready: true, questions: 0 }, ENV, 100)
  assert.equal(s.ready, null)
  assert.equal(s.since, null)
  s = step(s, { t: "answer", comp: B, ready: true, questions: 0 }, ENV, 200)
  assert.equal(s.ready, true)
  assert.equal(s.since, 200)
})

test("typing in a field, an open list, or a moving pointer holds it; releasing restarts the full five seconds", () => {
  for (const reason of ["field", "list", "pointer", "hidden", "outside"] as const) {
    let s = run(touchedReady(0))
    s = step(s, { t: "hold", reason, on: true }, ENV, 3000)
    assert.equal(s.since, null, reason)
    s = step(s, { t: "tick" }, ENV, 60000)
    assert.equal(s.fires, 0, reason)
    s = step(s, { t: "hold", reason, on: false }, ENV, 61000)
    assert.equal(s.since, 61000, reason)
    s = step(s, { t: "tick" }, ENV, 61000 + AUTO_START_MS - 1)
    assert.equal(s.fires, 0, reason)
    s = step(s, { t: "tick" }, ENV, 61000 + AUTO_START_MS)
    assert.equal(s.fires, 1, reason)
  }
})

test("two holds at once: it waits for both to let go", () => {
  let s = run(touchedReady(0))
  s = run([[1, { t: "hold", reason: "field", on: true }], [2, { t: "hold", reason: "pointer", on: true }], [3, { t: "hold", reason: "field", on: false }]], ENV, s)
  assert.equal(s.since, null)
  s = step(s, { t: "hold", reason: "pointer", on: false }, ENV, 10)
  assert.equal(s.since, 10)
  // Repeating a hold that is already as asked changes nothing.
  assert.equal(step(s, { t: "hold", reason: "pointer", on: false }, ENV, 11), s)
})

test("Esc stops it until the next touch", () => {
  let s = run(touchedReady(0))
  s = step(s, { t: "stop" }, ENV, 2000)
  assert.equal(s.since, null)
  assert.equal(progressOf(s, 2000), null)
  s = step(s, { t: "tick" }, ENV, 99000)
  assert.equal(s.fires, 0)
  // The next touch (a change of choices) brings a new composition, and it counts again.
  s = run([[100000, { t: "touch", key: "school", changed: true }], [100000, { t: "composed", comp: B }], [100001, { t: "answer", comp: B, ready: true, questions: 0 }]], ENV, s)
  assert.equal(s.stopped, false)
  assert.equal(s.since, 100001)
  // The same composition after a stop: a touch that changes nothing lifts the stop too.
  let t = run(touchedReady(0))
  t = step(t, { t: "stop" }, ENV, 1)
  t = step(t, { t: "touch", key: "school", changed: false }, ENV, 2)
  assert.equal(t.since, 2)
})

test("closing the panel, a change of department, repo, sub or block, or a start by hand clears it", () => {
  let s = run(touchedReady(0))
  s = step(s, { t: "reset" }, ENV, 1000)
  assert.deepEqual([s.touched, s.since, s.holds, s.stopped], [[], null, [], false])
  // Reopened with the same remembered choices: nothing was touched, so no ring however long it waits.
  s = step(s, { t: "tick" }, ENV, 60000)
  assert.equal(s.since, null)
  assert.equal(s.fires, 0)
  // A closed panel has no ring even when the state was ready and touched.
  const live = run(touchedReady(0))
  assert.equal(ringOn(live, { ...ENV, open: false }), false)
  assert.equal(step(live, { t: "tick" }, { ...ENV, open: false }, 3000).since, null)
})

test("no ring while a run is going or when the setting is off; the full five seconds start again after", () => {
  let s = run(touchedReady(0), { ...ENV, busy: true })
  assert.equal(s.since, null)
  s = step(s, { t: "tick" }, ENV, 40000)
  assert.equal(s.since, 40000)
  const off = run(touchedReady(0), { ...ENV, autoStart: false })
  assert.equal(off.since, null)
  assert.equal(step(off, { t: "tick" }, { ...ENV, autoStart: false }, 60000).fires, 0)
})

test("a new composition after it fired can fire again", () => {
  let s = run(touchedReady(0))
  s = step(s, { t: "tick" }, ENV, AUTO_START_MS)
  assert.equal(s.fires, 1)
  s = run([[6000, { t: "touch", key: "school", changed: true }], [6000, { t: "composed", comp: B }], [6001, { t: "answer", comp: B, ready: true, questions: 0 }]], ENV, s)
  s = step(s, { t: "tick" }, ENV, 6001 + AUTO_START_MS)
  assert.equal(s.fires, 2)
})

test("touched keys are kept once each, in order", () => {
  const s = run([[0, { t: "touch", key: "b", changed: false }], [1, { t: "touch", key: "a", changed: false }], [2, { t: "touch", key: "b", changed: false }]])
  assert.deepEqual(s.touched, ["b", "a"])
})

test("with prefers-reduced-motion the progress moves in fifths", () => {
  const s = run(touchedReady(0))
  assert.equal(progressOf(s, 900, true), 0)
  assert.equal(progressOf(s, 1000, true), 0.2)
  assert.equal(progressOf(s, 4999, true), 0.8)
  assert.equal(progressOf(s, 5000, true), 1)
  assert.equal(progressOf(s, 99999, false), 1)
})

test("the slots the person touched: a touched key that is a slot, and every slot that moved since the first touch", () => {
  const baseline = { format: "vertical", length: "about 0:30", school: "" }
  const set = { format: "horizontal", length: "about 0:30", school: "", new: "1", tone: "warm" }
  assert.deepEqual(touchedSlots(["ratio"], baseline, set).sort(), ["format", "tone"])
  assert.deepEqual(touchedSlots(["length"], baseline, set).sort(), ["format", "length", "tone"])
  assert.deepEqual(touchedSlots([], baseline, baseline), [])
})
