// node --test src/components/gabriel/control.test.ts
import assert from "node:assert/strict"
import { test } from "node:test"

import { aboutRun, changeLine, controlOf, statusLine } from "./control-pure.ts"
import type { PlanRun, RunState } from "./types.ts"

const run = (parent: string, state: RunState, more: Partial<PlanRun> = {}): PlanRun => ({ parent, state, step: null, steps: [], missing: [], refs: [], reason: null, ...more })

test("a question on progress, a stop and a change are read in both languages", () => {
  for (const s of ["how is it going?", "How's it going", "where are we?", "status", "كيف يسير العمل؟", "وين وصلنا؟", "أين وصلنا"]) assert.equal(controlOf(s)?.kind, "status", s)
  for (const s of ["stop", "Stop it.", "cancel the plan", "أوقف الخطة", "توقف"]) assert.equal(controlOf(s)?.kind, "stop", s)
  assert.deepEqual(controlOf("change step 3 to use the short version"), { kind: "change", n: 3, text: "use the short version" })
  assert.deepEqual(controlOf("غيّر الخطوة ٣ إلى النسخة القصيرة"), { kind: "change", n: 3, text: "النسخة القصيرة" })
})

test("work that only starts like one is work", () => {
  for (const s of ["stop the invoice emails", "how is it going with the Riyadh lead?", "status page for hogwarts", "change the header", "change step 3", "أوقف رسائل الفواتير", "cancel my booking"]) assert.equal(controlOf(s), null, s)
})

test("the words are about the plan that runs; a stop is never for one that ended", () => {
  const done = run("kun#1", "done")
  const going = run("kun#2", "running")
  assert.equal(aboutRun([going, done], { kind: "status" }), going)
  assert.equal(aboutRun([done], { kind: "status" }), done)
  assert.equal(aboutRun([done], { kind: "stop" }), null)
  assert.equal(aboutRun([], { kind: "status" }), null)
})

test("the state names both running steps, and a stop says why", () => {
  const s = (n: number) => ({ ref: `kun#${n}`, title: `T${n}`, n, lane: "build" })
  assert.equal(statusLine(run("kun#9", "running", { steps: [s(2), s(3)] }), false), "kun#9: Running step 2 (T2) and step 3 (T3).")
  assert.match(statusLine(run("kun#9", "failed", { reason: "node is not installed" }), false), /failed\. node is not installed/)
  assert.match(statusLine(run("kun#9", "running", { steps: [s(2)] }), true), /الخطوة 2 \(T2\)/)
})

test("a change that was not made says why", () => {
  assert.match(changeLine(3, { ok: true, reason: null }, false), /Step 3 is changed/)
  assert.match(changeLine(3, { ok: false, reason: "running" }, false), /running/)
  assert.ok(changeLine(3, { ok: false, reason: "new word" }, true).length > 5)
})
